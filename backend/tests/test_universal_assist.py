import unittest
from unittest.mock import AsyncMock, patch

from backend.universal_assist import AssistPlan, handle_universal_assist


class UniversalAssistTests(unittest.IsolatedAsyncioTestCase):
    async def test_returns_direct_answer_for_music_instead_of_link_launcher(self) -> None:
        fake_plan = AssistPlan(
            intent="answer",
            title="Relaxing Hindi Songs",
            reply="Try Kesariya (Arijit Singh), Shayad (Arijit Singh), and Tera Yaar Hoon Main.",
            query="best relaxing hindi songs",
        )
        with patch("backend.universal_assist._plan_with_gemini", new=AsyncMock(return_value=fake_plan)):
            result = await handle_universal_assist("koi ache gane dudho", language="auto")
        self.assertEqual(result["intent"], "answer")
        self.assertIn("Kesariya", result["reply"])
        self.assertEqual(result["source"], "gemini")

    async def test_fetches_live_weather_directly(self) -> None:
        fake_weather = {
            "location": "New Delhi, India",
            "temp_c": 24,
            "feels_like_c": 23,
            "humidity": 48,
            "precipitation_mm": 0,
            "wind_kmh": 8,
        }
        with patch("backend.universal_assist._plan_with_gemini", new=AsyncMock(return_value=None)):
            with patch("backend.universal_assist._fetch_live_weather", new=AsyncMock(return_value=fake_weather)):
                result = await handle_universal_assist("aaj mausam kaisa hai in Delhi")
        self.assertEqual(result["intent"], "weather")
        self.assertIn("24°C", result["reply"])
        self.assertEqual(result["source"], "open_meteo")

    async def test_demo_form_intent_returns_cleanly(self) -> None:
        fake_plan = AssistPlan(
            intent="demo_form",
            title="Demo Form",
            reply="Starting demo form workflow.",
            query="fill demo form",
        )
        with patch("backend.universal_assist._plan_with_gemini", new=AsyncMock(return_value=fake_plan)):
            result = await handle_universal_assist("mera demo form bhar do")
        self.assertEqual(result["intent"], "demo_form")


if __name__ == "__main__":
    unittest.main()
