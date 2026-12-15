import assert from 'node:assert/strict';
import {roomOverview,radiatorTotals} from '../custom_components/heizungsmanager/frontend/overview.js';
const now=Date.now(),id='climate.az_therm_mqtt2',controller='climate.az_vtherm';
const config={room_id:'arbeitszimmer',radiators:controller,radiator_energy_sensor:'energy',radiator_energy_period:'daily'};
const states={
 room:{state:'ok',attributes:{entry_id:'az',config,temperature:22,target:19.5,updated:new Date(now).toISOString(),plan:[]}},
 [controller]:{state:'heat',attributes:{hvac_action:'idle',valve_open_percent:35,vtherm_over_climate:{underlying_entities:[id]}}},
 [id]:{state:'heat',attributes:{hvac_action:'heating'}},
 'number.az_therm_mqtt2_heating_valve_position':{state:'85'},
 'number.az_therm_mqtt2_idle_valve_position':{state:'4'},
 energy:{state:'3.1',attributes:{source:'power',unit_of_measurement:'kWh'}},
 power:{state:'480',attributes:{unit_of_measurement:'W'}}
};
const room=()=>roomOverview(states,now)[0];
const totals=()=>radiatorTotals(states,[room()],{},now);
const a=states[controller].attributes;
for(const value of [35,90]){
 a.valve_open_percent=value;
 assert.equal(room().status,'Ruht');
 assert.equal(room().heating,false);
 assert.equal(room().openings[0].value,4);
 assert.equal(totals().watts,0);
 assert.equal(totals().kwh,3.1);
}
a.hvac_action='heating';
assert.equal(room().status,'Heizt');
assert.equal(room().openings[0].value,85);
assert.equal(totals().watts,480);
states[controller].state='off';
assert.equal(room().heating,false);
states[controller].state='heat';
delete a.hvac_action;
states[id].attributes.hvac_action='idle';
assert.equal(room().heating,false);
delete states[id].attributes.hvac_action;
assert.equal(room().heating,true);
assert.deepEqual(room().openings,[]);
const legacy='climate.az_thermostat_mqtt';
a.vtherm_over_climate.underlying_entities=[legacy];
states[legacy]={state:'heat',attributes:{hvac_action:'idle'}};
states['number.az_thermostat_mqtt_valve_closing_degree']={state:'30'};
assert.equal(room().openings[0].value,70);
assert.equal(room().heating,false);
config.heat_pump='climate.pump';
states[config.heat_pump]={state:'heat',attributes:{hvac_action:'heating'}};
assert.equal(room().heating,true);
