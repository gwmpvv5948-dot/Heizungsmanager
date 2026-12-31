import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEnergyHistory,dayStart,counterToday,consumptionRows} from '../custom_components/heizungsmanager/frontend/consumption.js';
import {radiatorTotals,overviewHTML} from '../custom_components/heizungsmanager/frontend/overview.js';

const now=new Date('2026-12-31T14:00:00Z'), zone='Europe/Berlin';
const start=dayStart(now,zone), hour=3600000, ms=start.getTime();
const state=(value,unit='kWh')=>({state:String(value),attributes:{unit_of_measurement:unit}});
const point=(value,time=ms,unit='kWh')=>({lu:time/1000,s:String(value),a:{unit_of_measurement:unit}});
const bucket=(value,end=ms)=>({start:end-hour,end,state:value,sum:99000});
const config=(id,period='total')=>({room_name:id,room_id:id,radiators:'climate.'+id,radiator_energy_sensor:id,radiator_energy_period:period});
function mock(states,history,statistics) {
  const calls=[];
  return {states,connection:{},calls,config:{time_zone:zone},async callWS(q){
    calls.push(q);
    if(q.type==='history/history_during_period')return typeof history==='function'?history(q):history;
    if(q.type==='recorder/statistics_during_period')return typeof statistics==='function'?statistics(q):statistics;
    throw new Error('Unexpected API '+q.type);
  }};
}
const result=(history,current)=>counterToday(history,current,start,now);

test('A valid boundary from detail history is authoritative, even if carried from yesterday',async()=>{
  const input={a:[point(5,ms-hour)],b:[point(0)]};
  const hass=mock({a:state(7),b:state(1)},input,{});
  const data=await loadEnergyHistory(hass,start,['a','b'],['a','b']);
  assert.equal(hass.calls.length,1);
  assert.equal(result(data.a,hass.states.a).value,2);
  assert.equal(result(data.b,hass.states.b).value,1);
  assert.deepEqual(data,input);
});

test('One targeted query for missing totals only, with the exact preceding hour in kWh',async()=>{
  const states={a:state(7000,'Wh'),b:state(4),c:state(8),daily:state(17),power:state(478,'W')};
  const history={a:[point(6000,ms+1000,'Wh')],b:[point(1,ms-1),point('unavailable')],c:[point(3)],daily:[point(5)]};
  const copy=structuredClone(history);
  const hass=mock(states,history,{a:[bucket(100,ms+hour),bucket(5)],b:[bucket(0)],c:[bucket(9)]});
  const data=await loadEnergyHistory(hass,start,Object.keys(states),['a','a','b','c']);
  assert.deepEqual(hass.calls[1],{type:'recorder/statistics_during_period',statistic_ids:['a','b'],
    period:'hour',types:['state'],units:{energy:'kWh'},start_time:'2026-12-30T22:00:00.000Z',end_time:'2026-12-30T23:00:00.000Z'});
  assert.equal(hass.calls.length,2);
  assert.deepEqual(history,copy);
  assert.equal(result(data.a,states.a).value,2);
  assert.equal(result(data.b,states.b).value,4);
  assert.equal(result(data.c,states.c).value,5);
  assert.equal(data.daily,history.daily);
  assert.equal(data.power,undefined);
  assert.match(consumptionRows(states,config('a'),data.a,now,zone)[0].note,/Stundenstatistik/);
  assert.equal(consumptionRows(states,config('daily','daily'),data.daily,now,zone)[0].value,17);
});

test('A missing, invalid, negative or off-by-one statistic cannot become zero or a sum',async()=>{
  for(const rows of [[],[bucket(null)],[bucket('')],[bucket(false)],[bucket(NaN)],[bucket(Infinity)],
    [bucket(-2)],[bucket(7,ms-hour)],[bucket(7,ms+hour)],[{...bucket(3),start:ms-300000}],[{end:ms,start:ms-hour,sum:12}]]) {
    const hass=mock({a:state(9)},{a:[point(8,ms+hour)]},{a:rows});
    const h=await loadEnergyHistory(hass,start,['a'],['a']);
    assert.equal(result(h.a,hass.states.a).value,null);
  }
});

test('Preserve resets, restored readings and gaps through the ordinary counter calculation',async()=>{
  const hass=mock({a:state(.5),b:state('unavailable'),c:{...state(1),attributes:{restored:true,unit_of_measurement:'kWh'}}},
    {a:[point(11,ms+hour),point(10.98,ms+2*hour),point('unknown',ms+3*hour),point(.02,ms+4*hour)]},{a:[bucket(10)]});
  const h=await loadEnergyHistory(hass,start,['a','b','c'],['a','b','c']);
  assert.deepEqual(hass.calls[1].statistic_ids,['a']);
  assert.equal(result(h.a,hass.states.a).value,1.5);
  assert.match(result(h.a,hass.states.a).note,/unvollständig/);
  assert.equal(result(h.b,hass.states.b).value,null);
  assert.equal(result(h.c,hass.states.c).value,null);
});

test('Detail failure still permits a marked estimate, statistics failure keeps other rooms and retries',async()=>{
  const fail=()=>{throw new Error('offline')};
  const hass=mock({a:state(5)},fail,{a:[bucket(3)]});
  const fallback=await loadEnergyHistory(hass,start,['a'],['a']);
  assert.equal(result(fallback.a,hass.states.a).value,2);
  assert.match(result(fallback.a,hass.states.a).note,/unvollständig/);
  let retry=false;
  const other=mock({a:state(3),b:state(4)},{b:[point(1)]},()=>retry?{a:[bucket(2)]}:fail());
  const h=await loadEnergyHistory(other,start,['a','b'],['a','b']);
  assert.equal(result(h.a,other.states.a).value,null);
  assert.equal(result(h.b,other.states.b).value,3);
  retry=true;
  const fresh=await loadEnergyHistory(other,start,['a','b'],['a','b']);
  assert.equal(result(fresh.a,other.states.a).value,1);
});

test('Cache is shared in flight, scoped to the connection and date, and bypassed on history recovery',async()=>{
  let repaired=false;
  const h=mock({a:state(9)},()=>repaired?{a:[point(6)]}:{},q=>({a:[bucket(2,Date.parse(q.end_time))]}));
  const load=(hass,date=start)=>loadEnergyHistory(hass,date,['a'],['a']);
  const [a,b]=await Promise.all([load(h),load({...h})]);
  assert.equal(result(a.a,h.states.a).value,7);
  assert.deepEqual(a,b);
  await load(h);
  const count=()=>h.calls.filter(q=>q.period==='hour').length;
  assert.equal(count(),1);
  repaired=true;
  assert.equal(result((await load(h)).a,h.states.a).value,3);
  repaired=false;
  await load({...h,connection:{}});
  assert.equal(count(),2);
  const tomorrow=new Date(ms+24*hour);
  await load(h,tomorrow);
  assert.equal(count(),3);
  assert.equal(counterToday(a.a,h.states.a,tomorrow,new Date(+tomorrow+hour)).value,null);
});

test('The previous hour is absolute even on DST transition days',async()=>{
  for(const time of ['2026-03-29T13:00Z','2026-10-25T13:00Z','2026-10-26T13:00Z']){
    const d=dayStart(new Date(time),zone);
    const h=mock({a:state(2)},{},{a:[bucket(1,+d)]});
    const data=await loadEnergyHistory(h,d,['a'],['a']);
    assert.equal(Date.parse(h.calls[1].end_time),+d);
    assert.equal(Date.parse(h.calls[1].start_time),+d-hour);
    assert.equal(counterToday(data.a,h.states.a,d,new Date(time)).value,1);
  }
});

test('The overview and room cards agree on synthetic cumulative readings, including zero usage',async()=>{
  const values=[[10,10.250],[12,12.750],[8,8.005],[7,7.452],[3,3]];
  const states={},ids=[],statistics={},rooms=[];
  for(const [i,[prev,live]] of values.entries()) {
    const id='r'+i, cfg=config(id);
    ids.push(id);states[id]=state(live);statistics[id]=[bucket(prev)];
    rooms.push({config:cfg});
    states['plan.'+id]={state:'on',attributes:{entry_id:id,plan:[],config:cfg,updated:now.toISOString(),temperature:20}};
  }
  const h=mock(states,{},statistics);
  const history=await loadEnergyHistory(h,start,ids,ids);
  const total=radiatorTotals(states,rooms,history,+now,zone);
  const sum=rooms.reduce((v,r)=>v+consumptionRows(states,r.config,history[r.config.radiator_energy_sensor],now,zone)[0].value,0);
  assert.equal(total.energyCount,5);
  assert.equal(total.kwh.toFixed(3),'1.457');
  assert.equal(sum.toFixed(3),'1.457');
  const heat=d=>overviewHTML(states,'all',+now,d,zone).split('Heizwärme heute')[1];
  assert.match(heat({}),/Tagesdaten fehlen/);
  assert.match(heat(history),/1,46 <span>kWh/);
  assert.doesNotMatch(heat(history),/Tagesdaten fehlen|Räume ohne Daten/);
});
