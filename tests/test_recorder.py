"""Verify the sensor contract without loading Home Assistant."""
import ast
from pathlib import Path
from types import SimpleNamespace
import unittest


class RecorderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = Path(__file__).resolve().parents[1] / "custom_components/heizungsmanager/sensor.py"
        tree = ast.parse(source.read_text())
        tree.body = [node for node in tree.body if isinstance(node, ast.ClassDef)]
        attrs = SimpleNamespace(CELSIUS="°C", TEMPERATURE="temperature", MEASUREMENT="measurement")
        cls.entities = {
            "SensorEntity": type("SensorEntity", (), {}),
            "CoordinatorEntity": type("CoordinatorEntity", (), {}),
            "UnitOfTemperature": attrs,
            "SensorDeviceClass": attrs,
            "SensorStateClass": attrs,
        }
        exec(compile(tree, str(source), "exec"), cls.entities)

    def sensor(self, name):
        sensor = object.__new__(self.entities[name])
        sensor.coordinator = SimpleNamespace(data={
            "temperature": 20.5, "status": "Tag", "plan": [{"target": 21}],
            "temperature_info": {"sources": ["primary"], "learning_paused": False},
        })
        return sensor

    def test_temperature_and_source_diagnostics_remain_live(self):
        sensor = self.sensor("RoomTemperatureSensor")
        self.assertEqual(sensor.native_value, 20.5)
        self.assertEqual(sensor._attr_state_class, "measurement")
        self.assertEqual(sensor.extra_state_attributes["sources"], ["primary"])
        self.assertEqual(sensor._unrecorded_attributes, {"sources"})

    def test_plan_and_temperature_diagnostics_remain_live(self):
        sensor = self.sensor("HeatingPlanSensor")
        self.assertEqual(sensor.native_value, "Tag")
        self.assertEqual(sensor.extra_state_attributes["plan"][0]["target"], 21)
        self.assertIn("sources", sensor.extra_state_attributes["temperature_info"])
        self.assertEqual(sensor._unrecorded_attributes, {
            "plan", "history", "config", "model", "updated", "temperature_info",
        })
