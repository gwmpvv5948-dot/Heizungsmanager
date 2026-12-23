from datetime import datetime, timezone
from types import SimpleNamespace as N
import unittest
from test_control import DEFAULTS
from test_heating.house_heat import advance,HouseHeat


def row(t,v,unit='kWh'):
    return N(last_updated=datetime.fromtimestamp(t,timezone.utc),state=str(v),attributes={'unit_of_measurement':unit})

class HouseMeterTests(unittest.TestCase):
    def test_only_increments_after_physical_reading_are_added(self):
        r=advance({},[row(50,100),row(150,102)],row(200,103),100,200,'sensor.e')
        self.assertEqual(r['added'],3);self.assertFalse(r['partial'])
    def test_checkpoint_prevents_double_counting_across_refresh_and_restart(self):
        first=advance({},[row(50,100),row(150,102)],row(200,103),100,200,'sensor.e')
        second=advance(first,[row(150,102),row(220,104)],row(250,105),200,250,'sensor.e')
        self.assertEqual(second['added'],5)
    def test_counter_reset_and_units(self):
        r=advance({},[row(50,1000,'Wh'),row(150,1500,'Wh'),row(180,100,'Wh')],row(200,200,'Wh'),100,200,'sensor.e')
        self.assertAlmostEqual(r['added'],.7)
    def test_missing_baseline_never_adds_lifetime_counter(self):
        r=advance({},[row(150,999)],row(200,1000),100,200,'sensor.e')
        self.assertEqual(r['added'],1);self.assertTrue(r['partial'])
    def test_source_change_retains_old_contribution_without_adding_new_lifetime(self):
        old={'source':'old','last':100,'added':2,'until':200}
        r=advance(old,[row(190,800),row(250,801)],row(300,802),200,300,'new')
        self.assertEqual(r['added'],4)
    def test_unavailable_keeps_last_reading_and_counts_recovery_once(self):
        reading = advance({}, [row(50, 100), row(90, 'unknown')],
                          row(200, 'unavailable'), 100, 200, 'sensor.e')
        self.assertEqual(reading['last'], 100)
        self.assertEqual(reading['added'], 0)
        self.assertFalse(reading['partial'])
        recovered = advance(reading, [row(210, 102)], row(250, 102),
                            200, 250, 'sensor.e')
        self.assertEqual(recovered['added'], 2)
        self.assertFalse(recovered['partial'])

class HouseMeterConfigTests(unittest.IsolatedAsyncioTestCase):
    async def test_config_requires_confirmed_nonnegative_base_and_past_timestamp(self):
        meter=HouseHeat(N(data={},states=N(get=lambda _:None)))
        for base,stamp in ((-1,1),(float('nan'),1),(100,float('inf')),(100,9999999999)):
            with self.assertRaises(ValueError):await meter.configure(base,stamp)
    async def test_shared_base_is_saved_and_reconfiguring_starts_new_accounting(self):
        from unittest.mock import AsyncMock
        meter=HouseHeat(N(data={'heizungsmanager':{}},states=N(get=lambda _:None)))
        meter.store.async_save=AsyncMock()
        meter.data={'rooms':{'old':{'added':99}}}
        await meter.configure(34759,100)
        self.assertEqual(meter.data['rooms'],{})
        self.assertEqual(meter.status()['total_kwh'],34759)
        self.assertTrue(meter.status()['incomplete'])
        meter.store.async_save.assert_awaited()

class SeparateHouseSettingsTests(unittest.IsolatedAsyncioTestCase):
    async def test_number_then_datetime_and_reverse_both_preserve_other_setting(self):
        from unittest.mock import AsyncMock
        date=datetime(2020,1,1,tzinfo=timezone.utc)
        for first in ('base','time'):
            meter=HouseHeat(N(data={'heizungsmanager':{}},states=N(get=lambda _:None)))
            meter.store.async_save=AsyncMock()
            if first=='base':
                await meter.set_base(34759)
                self.assertFalse(meter.status()['configured'])
                await meter.set_start(date)
            else:
                await meter.set_start(date)
                self.assertFalse(meter.status()['configured'])
                await meter.set_base(34759)
            self.assertTrue(meter.status()['configured'])
            self.assertEqual(meter.data['base_kwh'],34759)
            self.assertEqual(meter.data['start'],date.timestamp())

class HouseReadingTests(unittest.IsolatedAsyncioTestCase):
    async def test_reading_compares_interval_and_rebases(self):
        from unittest.mock import AsyncMock
        meter = HouseHeat(N(data={}))
        meter.store.async_save = AsyncMock()
        meter.async_refresh = AsyncMock()
        meter.data = {'base_kwh': 100, 'start': datetime.now(timezone.utc).timestamp() - 2 * 86400,
                      'rooms': {'room': {'added': 9}}}
        result = await meter.record_reading(110)
        self.assertAlmostEqual(result['comparison_percent'], -10)
        self.assertAlmostEqual(result['daily_extra_kwh'], .5, places=5)
        self.assertAlmostEqual(result['total_kwh'], 110)
        self.assertAlmostEqual(result['added_kwh'], 0)

    async def test_lower_reading_rebases_without_learning_from_correction(self):
        from unittest.mock import AsyncMock
        meter = HouseHeat(N(data={}))
        meter.store.async_save = AsyncMock()
        meter.async_refresh = AsyncMock()
        history = {'2026-01-02': {'kwh': 8, 'partial': False, 'seconds': 86400}}
        start = datetime.now(timezone.utc).timestamp() - 2 * 86400
        meter.data = {'base_kwh': 35370.02, 'start': start, 'daily_extra_kwh': 2,
                      'rooms': {'room': {'added': 23.1}}, 'daily_usage': history,
                      'year_baseline': {'year': 2026, 'kwh': 31000}}
        result = await meter.record_reading(35322.33)
        self.assertEqual(meter.store.async_save.await_args.args[0]['base_kwh'], 35322.33)
        self.assertGreater(result['start'], start)
        self.assertAlmostEqual(result['total_kwh'], 35322.33, places=3)
        self.assertEqual(result['radiator_kwh'], 0)
        self.assertEqual(result['daily_extra_kwh'], 2)
        self.assertIsNone(result['comparison_percent'])
        self.assertEqual(meter.data['daily_usage'], history)
        self.assertEqual(meter.data['year_baseline']['kwh'], 31000)
        meter.data['rooms'] = {'room': {'added': 1}}
        self.assertAlmostEqual(meter.status()['total_kwh'], 35323.33, places=3)

    async def test_invalid_readings_are_rejected_before_refresh(self):
        from unittest.mock import AsyncMock
        meter = HouseHeat(N(data={}))
        meter.async_refresh = AsyncMock()
        for value in (-1, float('nan'), float('inf'), 1_000_000_001):
            with self.assertRaises(ValueError):
                await meter.record_reading(value)
        meter.async_refresh.assert_not_awaited()

class RestoredCounterTests(unittest.TestCase):
    def test_real_az_rollback_never_adds_lifetime_total(self):
        r=advance({},[row(50,110.117),row(150,111.044),row(180,111.042)],row(200,111.055),100,200,'sensor.az')
        self.assertAlmostEqual(r['added'],.938)
        self.assertAlmostEqual(r['last'],111.055)
    def test_rollback_checkpoint_survives_refresh_restart(self):
        r=advance({'source':'s','last':45.138,'added':.25},[],row(200,45.120),100,200,'s')
        self.assertEqual(r['last'],45.138)
        r=advance(r,[row(230,45.13)],row(250,45.229),200,250,'s')
        self.assertAlmostEqual(r['added'],.341)
    def test_ambiguous_drop_does_not_invent_consumption(self):
        r=advance({'source':'s','last':100,'added':2},[],row(200,80),100,200,'s')
        self.assertEqual(r['added'],2);self.assertEqual(r['last'],100);self.assertTrue(r['partial'])
    def test_restored_energy_state_is_ignored(self):
        restored=row(150,45);restored.attributes['restored']=True
        r=advance({'source':'s','last':50,'added':2},[restored],row(200,51),100,200,'s')
        self.assertEqual(r['added'],3)
