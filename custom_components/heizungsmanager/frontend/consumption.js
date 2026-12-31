/* Energy values use one common local day; power is never treated as energy. */
export function energyKwh(state) {
  if(state?.state==null || state.attributes?.restored || ['unknown','unavailable',''].includes(state.state) || String(state.state).trim()==='')return null;
  const scale={Wh:.001,kWh:1,MWh:1000}[state.attributes?.unit_of_measurement];
  const value=Number(state.state);
  return scale && Number.isFinite(value) && value>=0 ? value*scale : null;
}
export function dayStart(now=new Date(),zone='Europe/Berlin') {
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const parts=date=>Object.fromEntries(formatter.formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));
  const d=parts(now);const wanted=Date.UTC(d.year,d.month-1,d.day);let stamp=wanted;
  for(let i=0;i<3;i++) {
    const p=parts(new Date(stamp));const wall=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);
    stamp+=wanted-wall;
  }
  return new Date(stamp);
}
const timestamp=point=>typeof point.lu==='number'?point.lu*1000:Date.parse(point.last_updated || point.last_changed);
const readingKwh=(p,current)=>energyKwh({state:p.s??p.state,attributes:p.a??p.attributes??current?.attributes});
function hasDayStart(points,current,midnight) {
  let latest;
  for(const p of points) {
    const time=timestamp(p);
    if(time<=midnight && (!latest || time>=timestamp(latest)))latest=p;
  }
  return latest!=null && readingKwh(latest,current)!==null;
}

// Share only verified midnight readings within the same HA connection and day.
// The frontend requests hourly statistics only for cumulative radiator meters.
const midnightCache=new WeakMap();
async function hourlyStarts(hass,midnight,ids) {
  const connection=hass.connection || hass;
  let day=midnightCache.get(connection);
  if(day?.midnight!==midnight) {
    day={midnight,values:new Map()};
    midnightCache.set(connection,day);
  }
  const missing=ids.filter(id=>!day.values.has(id));
  if(missing.length) {
    const begin=midnight-3600000;
    const query=Promise.resolve().then(()=>hass.callWS({
      type:'recorder/statistics_during_period',statistic_ids:missing,period:'hour',
      start_time:new Date(begin).toISOString(),end_time:new Date(midnight).toISOString(),
      types:['state'],units:{energy:'kWh'}
    }));
    for(const id of missing) {
      // HA returns bucket bounds in milliseconds. Use the counter at the end
      // of the previous hour, never its accumulated sum or today's first hour.
      const value=query.then(data=>{
        const rows=data?.[id];
        const row=Array.isArray(rows) && rows.find(r=>r?.start===begin && r.end===midnight);
        return Number.isFinite(row?.state) && row.state>=0 ? row.state : null;
      }).catch(()=>null);
      day.values.set(id,value);
      value.then(v=>{if(v===null)day.values.delete(id);});
    }
  }
  return Promise.all(ids.map(id=>day.values.get(id)));
}

export async function loadEnergyHistory(hass,start,ids,counters) {
  const midnight=start.getTime();
  let history;
  try {
    history=await hass.callWS({type:'history/history_during_period',start_time:start.toISOString(),
      entity_ids:ids,include_start_time_state:true,significant_changes_only:true,
      minimal_response:false,no_attributes:false});
  } catch {
    // The statistics API may still work when detail history is unavailable.
  }
  const result={...history};
  const missing=[...new Set(counters)].filter(id=>ids.includes(id) &&
    energyKwh(hass.states[id])!==null && !hasDayStart(result[id] || [],hass.states[id],midnight));
  if(!missing.length)return result;
  const values=await hourlyStarts(hass,midnight,missing);
  missing.forEach((id,index)=>{
    const kwh=values[index];
    if(kwh==null)return;
    const later=(result[id] || []).filter(p=>timestamp(p)>midnight);
    // This point exists only in the display. Keep all later readings so
    // counterStep still accounts for resets and short backwards jumps.
    const first={lu:midnight/1000,s:String(kwh),a:{unit_of_measurement:'kWh'},
      hourlyStart:true,detailUnavailable:history==null};
    result[id]=[first,...later];
  });
  return result;
}
export function counterStep(previous,value) {
  if(value>=previous)return {delta:value-previous,last:value,uncertain:false};
  const drop=previous-value;
  if(value<=Math.min(.1,previous*.1)&&drop>=.05)return {delta:value,last:value,uncertain:false};
  if(drop<=Math.max(.5,previous*.02))return {delta:0,last:previous,uncertain:false};
  if(value<=previous*.5)return {delta:value,last:value,uncertain:false};
  return {delta:0,last:previous,uncertain:true};
}
export function counterToday(points,current,start,now=new Date()) {
  const live=energyKwh(current);
  if(live===null)return {value:null,note:'Energiezähler nicht verfügbar'};
  const readings=(points||[]).map(p=>({time:timestamp(p),value:readingKwh(p,current),point:p})).filter(p=>Number.isFinite(p.time)).sort((a,b)=>a.time-b.time);
  const first=readings.filter(p=>p.time<=start.getTime()).at(-1);
  if(!first || first.value===null || (first.point.hourlyStart && first.time!==start.getTime()))return {value:null,note:'Kein gültiger Zählerstand zu Tagesbeginn in der HA-Historie'};
  let previous=first.value,total=0,gap=Boolean(first.point.detailUnavailable);
  for(const point of [...readings.filter(p=>p.time>start.getTime() && p.time<=now.getTime()),{time:now.getTime(),value:live}]) {
    if(point.value===null) {gap=true;continue;}
    const step=counterStep(previous,point.value);
    total+=step.delta;previous=step.last;gap ||= step.uncertain;
  }
  const source=first.point.hourlyStart?'Stand um 00:00 Uhr aus der HA-Stundenstatistik':'';
  const note=gap?[source,'Historielücke – Verbrauch möglicherweise unvollständig'].filter(Boolean).join(' · ')
    :source || 'Aus kumulativem Zähler seit 00:00 Uhr mit Korrektur kleiner Rücksprünge und Rücksetzungen';
  return {value:Math.max(0,total),note};
}
export function powerWatts(state) {
  if(!state || ['unknown','unavailable',''].includes(state.state) || String(state.state).trim()==='')return null;
  const scale={W:1,kW:1000}[state.attributes?.unit_of_measurement];
  const value=Number(state.state);
  return scale && Number.isFinite(value) && value>=0 ? value*scale : null;
}
export function consumptionRows(states,config,history=null,now=new Date(),zone='Europe/Berlin') {
  const rows=[];
  if(config.heat_pump && config.pump_daily_energy_sensor) {
    const watts=powerWatts(states[config.power_sensor]);
    rows.push({key:'pump',label:'Midea · Strom',quality:'Gemessen · Stromzähler',entity:config.pump_daily_energy_sensor,value:energyKwh(states[config.pump_daily_energy_sensor]),watts,note:'Heutiger Tageszähler der Midea'});
  }
  if(config.radiators && config.radiator_energy_sensor) {
    const result=config.radiator_energy_period==='daily'?{value:energyKwh(states[config.radiator_energy_sensor]),note:'Heutiger Tageszähler der Heizkörper'}:counterToday(history,states[config.radiator_energy_sensor],dayStart(now,zone),now);
    rows.push({key:'radiators',label:'Heizkörper · Energie',quality:'VTherm-Schätzung',entity:config.radiator_energy_sensor,...result});
  }
  return rows;
}
