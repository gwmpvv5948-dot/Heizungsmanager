import test from 'node:test';
import assert from 'node:assert/strict';
import {roomOverview} from '../custom_components/heizungsmanager/frontend/overview.js';

const registered=new Map();
globalThis.customElements={get:name=>registered.get(name), define:(name,cls)=>registered.set(name,cls)};
globalThis.HTMLElement=class{attachShadow(){this.shadowRoot={}}};
globalThis.window={customCards:[]};
await import('../custom_components/heizungsmanager/frontend/panel.js');
const Panel=registered.get('heizungsmanager-panel');
const contact='binary_sensor.terrace';
const heater=()=>({state:'heat',attributes:{is_window_configured:true,window_manager:{
  window_state:'off',window_delay_sec:30,window_off_delay_sec:45,window_sensor_entity_id:contact
}}});
const field={key:'window_delay_seconds',label:'Ersatz',type:'number'};
function panel(){
  const p=new Panel();
  p.draft={radiators:'climate.rad',heat_pump:'climate.ac',window_sensor:contact,window_delay_seconds:15};
  p._hass={states:{'climate.rad':heater(),'climate.ac':heater()}};
  return p;
}
test('VTherm displays one read-only setting including the closing time and direct settings link',()=>{
  const p=panel(),html=p.field(field);
  assert.match(html,/Öffnen 30 s · Schließen 45 s/);
  assert.match(html,/versatile_thermostat/);
  assert.equal(html.split('Öffnen').length,2);
  assert.doesNotMatch(html,/<input/);
  assert.equal(p.draft.window_delay_seconds,15);
  p._hass.states['climate.ac'].attributes.window_manager.is_window_bypass=true;
  assert.match(p.field(field),/Bypass aktiv/);
});
test('Local delay remains available when the contact differs or only one unit is protected',()=>{
  const p=panel();
  p._hass.states['climate.ac'].attributes.window_manager.window_sensor_entity_id='binary_sensor.other';
  assert.match(p.field(field),/name="window_delay_seconds"/);
  p.draft.heat_pump='';
  assert.doesNotMatch(p.field(field),/<input/);
  p._hass.states['climate.rad'].state='unavailable';
  assert.match(p.field(field),/<input/);
});
test('VTherm may not report both times. Keep real zero delays distinct from missing ones',()=>{
  const p=panel();
  p.draft.heat_pump='';
  const w=p._hass.states['climate.rad'].attributes.window_manager;
  w.window_delay_sec=0;
  delete w.window_off_delay_sec;
  assert.match(p.field(field),/Öffnen 0 s · Schließen –/);
  assert.doesNotMatch(p.field(field),/<input|undefined/);
});
test('A closed contact during the VTherm delay is shown as awaiting release',()=>{
  const states={'climate.rad':heater(),plan:{state:'Kontakt geschlossen',attributes:{
    updated:new Date().toISOString(),entry_id:'a',temperature:21,plan:[],window_closing:true,
    reason:'Warte auf die Freigabe durch VTherm',config:{radiators:'climate.rad',room_name:'Flur'}
  }}};
  const row=roomOverview(states)[0];
  assert.equal(row.status,'Freigabe ausstehend');
  assert.equal(row.rank,1);
  assert.match(row.context,/VTherm/);
});
