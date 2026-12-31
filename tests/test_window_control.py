"""Use the deployed coordinator with simulated HA states. No service leaves the test."""
import sys
import types
import unittest
from datetime import timedelta
from unittest.mock import AsyncMock, patch
from test_control import ControlTests as _base, NOW, dt, Store

coordinator = sys.modules['test_heating.coordinator']

class WindowTests(unittest.IsolatedAsyncioTestCase):
    prepare = _base.setUp

    def setUp(self):
        self.prepare()
        self.c.mode = 'Automatik'
        self.door = self.states['binary_sensor.wz_terasse']
        self.pump = self.states['climate.wz_midea_ac']
        self.rad = self.states['climate.wz_vtherm']
        self.pump.state = self.rad.state = 'heat'
        for device in [self.pump, self.rad]:
            device.attributes.update(is_window_configured=True, window_manager={
                'window_state':'off', 'is_window_bypass':False,
                'window_sensor_entity_id':self.door.entity_id, 'window_action':'window_turn_off',
                'window_delay_sec':90, 'window_off_delay_sec':60})
        self.c.config['window_delay_seconds']=5

    def vt(self, device, value):
        device.attributes['window_manager']['window_state']=value

    def tick_at(self, seconds):
        dt.now=lambda:NOW+timedelta(seconds=seconds)
        return self.c.async_tick()

    async def test_vtherm_owns_both_delays_and_both_heaters(self):
        self.door.state='on'
        self.door.last_changed=NOW
        self.c.previous=(NOW.timestamp()-400,19,4,0,0)
        self.c.commands={'heat_pump':('heat',18,NOW.timestamp()-300),'radiators':('heat',18,NOW.timestamp()-300)}
        await self.tick_at(70)
        self.assertIsNone(self.c.previous)
        self.assertTrue(self.c.data['window_open'])
        self.assertEqual(self.c.data['window_control'],'vtherm')
        self.service.assert_not_awaited()
        self.vt(self.pump,'on')
        self.vt(self.rad,'on')
        self.pump.state=self.rad.state='off'
        await self.tick_at(90)
        self.assertIn('VTherm', self.c.data['reason'])
        self.assertEqual(self.c.data['status'],'Terrassentür offen')
        self.door.state='off'
        self.vt(self.pump,'off')
        await self.tick_at(105)
        self.assertTrue(self.c.data['window_closing'])
        self.assertFalse(self.c.data['window_open'])
        self.assertIsNone(self.c.previous)
        self.service.assert_not_awaited()
        self.vt(self.rad,'off')
        await self.tick_at(150)
        self.assertFalse(self.c.data['window_closing'])
        self.assertIsNone(self.c.manual_until)
        self.assertTrue(self.service.await_count)

    async def test_follow_me_waits_for_last_window_release_and_respects_disabled_option(self):
        self.c.config["midea_follow_me"] = "on"
        self.c.send_midea_room_temperature = AsyncMock(return_value=19)
        self.door.state = "on"
        await self.tick_at(2)
        self.vt(self.rad, "on")
        self.door.state = "off"
        await self.tick_at(100)
        self.c.send_midea_room_temperature.assert_not_awaited()
        self.vt(self.rad, "off")
        await self.tick_at(160)
        self.c.send_midea_room_temperature.assert_awaited_once()
        self.c.config["midea_follow_me"] = "off"
        await self.tick_at(161)
        self.c.send_midea_room_temperature.assert_awaited_once()

    async def test_short_opening_no_device_commands(self):
        self.door.state='on'
        self.door.last_changed=NOW
        await self.tick_at(3)
        self.service.assert_not_awaited()
        self.door.state='off'
        await self.tick_at(4)
        self.assertFalse(self.c.data['window_closing'])
        self.assertIsNone(self.c.manual_until)

    async def test_only_unmanaged_device_gets_fallback_command(self):
        self.door.state='on'
        self.rad.attributes['window_manager']['window_sensor_entity_id']='binary_sensor.wrong'
        self.vt(self.pump,'on')
        await self.tick_at(50)
        self.assertEqual(self.c.data['window_control'],'mixed')
        self.assertEqual([x.args[2] for x in self.service.await_args_list],
                         [{'entity_id':self.rad.entity_id,'hvac_mode':'off'}])

    async def test_radiator_only_rooms(self):
        self.c.config['heat_pump']=''
        self.door.state='on'
        self.vt(self.rad,'on')
        for name in ['flur','arbeitszimmer','carla','alwin']:
            self.c.config['room_id']=name
            await self.tick_at(61)
            self.assertEqual(self.c.data['window_control'],'vtherm')
            self.assertEqual(self.c.data['status'],'Fenster/Tür offen')
        self.service.assert_not_awaited()

    async def test_bypass_and_observation_are_respected(self):
        self.door.state='on'
        for device in [self.pump,self.rad]:
            device.attributes['window_manager']['is_window_bypass']=True
            self.vt(device,'on')
        await self.tick_at(60)
        self.assertIn('Bypass',self.c.data['reason'])
        self.c.mode='Beobachten'
        self.door.state='unavailable'
        await self.tick_at(70)
        self.service.assert_not_awaited()

    async def test_sensor_fault_not_masked_by_vtherm(self):
        for value in ('unknown','unavailable'):
            self.door.state=value
            self.vt(self.pump,'on')
            await self.tick_at(50)
            self.assertTrue(self.c.data['window_unknown'])
            self.assertEqual(self.service.await_count,2)
            self.service.reset_mock()
            self.c.commands={}

    async def test_explicit_off_and_temperature_fault_still_stop_both(self):
        self.door.state='on'
        self.vt(self.pump,'on')
        self.c.mode='Aus'
        await self.tick_at(80)
        self.assertEqual(self.service.await_count,2)
        self.service.reset_mock()
        self.c.commands={}
        self.c.mode='Automatik'
        self.states['sensor.wz_temp'].state='unavailable'
        await self.tick_at(99)
        self.assertEqual(self.service.await_count,2)

    async def test_user_pause_survives_contact_cycle_and_storage(self):
        until=NOW+timedelta(minutes=30)
        self.c.manual_until=until
        self.c.manual_trigger={'entity_id':self.pump.entity_id,'changes':['test']}
        self.door.state='on'
        self.vt(self.pump,'on')
        await self.tick_at(80)
        self.door.state='off'
        await self.tick_at(90)
        self.vt(self.pump,'off')
        await self.tick_at(120)
        self.service.assert_not_awaited()
        with patch.object(Store,'async_save',new_callable=AsyncMock) as save:
            await self.c.async_save()
            saved=save.call_args.args[0]
        self.assertEqual(saved['manual_until'],until.timestamp())
        with patch.object(Store,'async_load',new_callable=AsyncMock,return_value=saved):
            reboot=coordinator.HeatingCoordinator(self.c.hass,self.c.entry)
            await reboot.async_initialize()
            self.assertEqual(reboot.manual_until,until)
            self.assertEqual(reboot.manual_trigger,self.c.manual_trigger)
            dt.now=lambda:NOW+timedelta(hours=1)
            other=coordinator.HeatingCoordinator(self.c.hass,self.c.entry)
            await other.async_initialize()
            self.assertIsNone(other.manual_until)

    async def test_cancelling_a_pause_by_saving_options_also_clears_storage(self):
        self.c.manual_until = NOW + timedelta(minutes=10)
        self.c.last_save = NOW.timestamp()
        self.c.async_load_temperature_history = AsyncMock()
        with patch.object(Store, "async_save", new_callable=AsyncMock) as save:
            await self.c.async_apply_options()
            self.assertIsNone(self.c.manual_until)
            self.assertIsNone(save.await_args.args[0]["manual_until"])

    async def test_restore_ignores_invalid_pause_description_but_honors_the_end_time(self):
        until = NOW + timedelta(minutes=10)
        saved = {"mode": "Automatik", "manual_until": until.timestamp(),
                 "manual_trigger": {"changes": [None]}}
        with patch.object(Store, "async_load", new_callable=AsyncMock, return_value=saved):
            await self.c.async_initialize()
        self.assertEqual(self.c.manual_until, until)
        self.assertIsNone(self.c.manual_trigger)
        self.service.assert_not_awaited()

    async def test_transient_reload_is_not_manual_but_later_real_change_is(self):
        self.c.commands={'radiators':('heat',18,NOW.timestamp()-100)}
        self.rad.state='off'
        self.c.hass.async_create_task=lambda task:task.close()
        self.c.async_changed(types.SimpleNamespace(data={'entity_id':self.rad.entity_id,
            'old_state':None,'new_state':self.rad}))
        await self.tick_at(2)
        self.assertIsNone(self.c.manual_until)
        self.service.assert_not_awaited()
        self.rad.state='heat'
        await self.tick_at(12)
        self.assertIsNone(self.c.manual_until)
        self.rad.state='off'
        await self.tick_at(30)
        self.assertIsNotNone(self.c.manual_until)


del _base
