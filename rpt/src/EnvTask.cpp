// Temperature and light intensity.
#include <math.h>
#include "Config.h"
#include "Tasks.h"

static float readCelsius() {
  if (TEMP_SENSOR == TempSensor::NTC) {
    const float raw = constrain(analogRead(PIN_TEMP), 1, 4094);
    const float ratio = raw / (4095.0f - raw);  // thermistor / 10k resistor
    return 1.0f / (logf(ratio) / NTC_BETA + 1.0f / 298.15f) - 273.15f;
  }
  const float mv = analogReadMilliVolts(PIN_TEMP);  // both sensors: 10 mV per degree
  return (TEMP_SENSOR == TempSensor::TMP36 ? mv - 500.0f : mv) / 10.0f;
}

void envTask(void*) {
  bool dark = false;  // ControlTask starts from the same value

  TickType_t wake = xTaskGetTickCount();
  for (;;) {
    const float celsius = readCelsius();
    xQueueOverwrite(temperatureMailbox, &celsius);

    const bool isDark = analogRead(PIN_LDR) < LDR_DARK_BELOW;
    if (isDark != dark) {
      dark = isDark;
      sendEvent(Event::Type::DARKNESS, dark);
    }

    vTaskDelayUntil(&wake, pdMS_TO_TICKS(ENV_PERIOD_MS));
  }
}
