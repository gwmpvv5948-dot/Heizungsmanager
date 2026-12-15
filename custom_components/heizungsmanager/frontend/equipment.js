import {wallHeaterSwitch,wallHeaterPowerId} from './energy-overview.js?v=0.3.35';
import {powerWatts} from './consumption.js?v=0.3.29';
/* Equipment snapshots; controls are handled by the card. No inferred valve positions. */
export const modeLabel = value => ({heat:'Heizen',cool:'Kühlen',heat_cool:'Heizen/Kühlen',auto:'Automatik',off:'Aus',fan_only:'Nur Lüfter',dry:'Entfeuchten',sleep:'Schlafen',heating:'Heizt',cooling:'Kühlt',idle:'Bereit',fan:'Lüfter läuft',drying:'Entfeuchtet',defrosting:'Abtauen',auto_fan_low:'Automatisch · niedrig',auto_fan_medium:'Automatisch · mittel',auto_fan_high:'Automatisch · hoch',low:'Niedrig',medium:'Mittel',high:'Hoch',silent:'Leise',turbo:'Turbo'})[value] || (value == null || value === '' ? 'Nicht gemeldet' : String(value));
export const swingLabel = value => ({off:'Aus',vertical:'Vertikal',horizontal:'Horizontal',both:'Vertikal + horizontal',on:'Ein'})[value] || (value == null || value === '' ? 'Nicht gemeldet' : String(value));
const available = state => Boolean(state && !['unknown','unavailable'].includes(state.state));
const attribute = (state,key) => available(state) ? state.attributes?.[key] : null;
const percent = state => {
  if(!available(state) || String(state.state).trim()==='')return null;
  const value=Number(state.state);
  return Number.isFinite(value) && value>=0 && value<=100 ? value : null;
};
function underlying(state) {
  const list=state?.attributes?.vtherm_over_climate?.underlying_entities || state?.attributes?.underlying_entities;
  return Array.isArray(list) ? [...new Set(list.filter(id=>typeof id==='string' && id.startsWith('climate.')))] : [];
}
function status(state) {
  return {available:available(state),mode:available(state)?modeLabel(state.state):'Nicht verfügbar',action:modeLabel(attribute(state,'hvac_action')),target:available(state) && Number.isFinite(state.attributes?.temperature)?state.attributes.temperature:null};
}
// A configured valve position is a setpoint, never proof of heat flow.
export function radiatorAction(state) {
  if(!available(state)) return null;
  if(state.state==='off') return 'off';
  const action=attribute(state,'hvac_action');
  return ['idle','off','heating'].includes(action)?action:null;
}
function deviceTemperatures(device) {
  if(!available(device) || device.attributes?.restored) return [];
  const {min_temp:min,max_temp:max,target_temp_step:step=0.5,supported_features:features}=device.attributes??{};
  if(Number.isInteger(features) && !(features & 1)) return [];
  if(![min,max,step].every(Number.isFinite)||step<=0||max<min||(max-min)/step>500) return [];
  return Array.from({length:Math.floor((max-min)/step+1e-8)+1},
    (_,i)=>Number((min+i*step).toFixed(3)));
}
export function equipmentStatus(states, config) {
  const tiles=[];
  if(config.radiators) {
    const controller=states[config.radiators];
    const devices=underlying(controller);
    for(const id of devices.length?devices:[config.radiators]) {
      const device=states[id];
      const base=id.slice('climate.'.length);
      const action=radiatorAction(controller)??radiatorAction(device);
      const prefix=`number.${base}_`;
      const heatId=prefix+'heating_valve_position',idleId=prefix+'idle_valve_position';
      const split=Boolean(states[heatId]||states[idleId]);
      const valveEntity=split
        ? (action==='heating'?heatId:action==='idle'?idleId:null)
        : prefix+'valve_closing_degree';
      const value=valveEntity?percent(states[valveEntity]):null;
      const opening=split?value:value===null?null:100-value;
      tiles.push({kind:'radiator',id,name:device?.attributes?.friendly_name || (devices.length?'Heizkörper':'Heizkörper-Regler'),...status(device),controllerMode:available(controller)?modeLabel(controller.state):'Nicht verfügbar',valveEntity,valveOpening:opening,valveClosing:opening===null?null:100-opening,valveAvailable:value!==null,splitValve:split,radiatorAction:action});
    }
  }
  if(config.heat_pump) {
    const controller=states[config.heat_pump];
    const id=underlying(controller)[0] || config.heat_pump;
    const device=states[id];
    // Never replace an unavailable physical device with apparently healthy wrapper data.
    const fan=attribute(device,'fan_mode') ?? (available(device)?attribute(controller,'fan_mode'):null);
    const fanModes=available(device) && Array.isArray(device.attributes?.fan_modes)?[...new Set(device.attributes.fan_modes.filter(value=>typeof value==='string' && value))]:[];
    const swing=attribute(device,'swing_mode') ?? (available(device)?attribute(controller,'swing_mode'):null);
    const swingModes=available(device) && Array.isArray(device.attributes?.swing_modes)?[...new Set(device.attributes.swing_modes.filter(value=>typeof value==='string' && value))]:[];
    tiles.push({kind:'heat_pump',id,temperatures:deviceTemperatures(device),swingModes,swingValue:swing,swing:swingLabel(swing),fanEntity:id,fanModes,fanValue:fan,watts:powerWatts(states[config.power_sensor]),name:'Midea · Klimaanlage',...status(device),controllerMode:available(controller)?modeLabel(controller.state):'Nicht verfügbar',fan:modeLabel(fan)});
  }
  const wall=states[wallHeaterSwitch];
  if((config.room_id??'wohnzimmer')==='wohnzimmer'&&wall){
    const valid=available(wall)&&!wall.attributes?.restored;
    const power=states[wallHeaterPowerId(config)];
    tiles.push({kind:'wall_heater',id:wallHeaterSwitch,name:'Wandheizung',
      mode:valid?(wall.state==='on'?'Ein':'Aus'):'Nicht verfügbar',
      watts:power?.attributes?.restored?null:powerWatts(power)});
  }
  return tiles;
}
