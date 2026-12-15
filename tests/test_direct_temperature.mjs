import test from 'node:test';
import assert from 'node:assert/strict';
let Card;
globalThis.window={};
globalThis.customElements={get:()=>null,define:(_,c)=>{Card=c;}};
globalThis.HTMLElement=class {attachShadow(){}};
await import('../custom_components/heizungsmanager/frontend/heizungsmanager-card.js');
const id='climate.wz_midea_ac';
function setup(wrapper=false){
  const calls=[],events={};
  const select={dataset:{deviceTemperature:id},value:'22.5',
    hasAttribute:k=>k==='data-device-temperature',addEventListener:(k,fn)=>{events[k]=fn;}};
  const card=new Card();
  card.shadowRoot={querySelectorAll:s=>s.includes('select[data-device-temperature]')?[select]:[],querySelector:()=>null};
  card.setConfig({entity:'plan',controlsOnly:true});
  const device={state:'heat',attributes:{temperature:21,min_temp:16,max_temp:30,target_temp_step:0.5,supported_features:1}};
  const states={plan:{attributes:{config:{heat_pump:wrapper?'climate.wrapper':id},target:19}},
    'climate.wrapper':{state:'heat',attributes:{underlying_entities:[id]}},[id]:device};
  card.hass={states,callService:async(...a)=>calls.push(a)};
  return {calls,events,select,card,device,states};
}
test('direct temperature sends one device command without mode or room override',async()=>{
  for(const wrapped of [false,true]){
    const {calls,events,card,states}=setup(wrapped);
    assert.match(card.shadowRoot.innerHTML,/value="21" selected/);
    assert.match(card.shadowRoot.innerHTML,/22,5 °C/);
    await events.change();
    assert.deepEqual(calls,[['climate','set_temperature',{entity_id:id,temperature:22.5}]]);
    assert.equal(states.plan.attributes.target,19);
  }
});
test('recheck bounds, device availability and increment before sending',async()=>{
  const {calls,events,select,device}=setup();
  for(const value of ['','15','31','22.25','NaN']){
    select.value=value;
    await events.change();
  }
  select.value='22.5';
  device.attributes.target_temp_step=1;
  await events.change();
  device.state='unavailable';
  select.value='22';
  await events.change();
  assert.deepEqual(calls,[]);
});
test('existing fan and swing controls keep their own services',async()=>{
  const {calls,events,select,device}=setup();
  for(const [kind,value] of [['fan','low'],['swing','vertical']]){
    device.attributes[kind+'_modes']=[value];
    select.dataset={[kind+'Mode']:id};
    select.hasAttribute=k=>k==='data-'+kind+'-mode';
    select.value=value;
    await events.change();
    assert.deepEqual(calls.at(-1),['climate','set_'+kind+'_mode',{entity_id:id,[kind+'_mode']:value}]);
  }
});
