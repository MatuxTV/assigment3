// Light switch and presence detector.
#include "ButtonFsm.h"
#include "Config.h"
#include "Tasks.h"

void inputTask(void*) {
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_PIR, INPUT);

  ButtonFsm button(DEBOUNCE_MS);
  bool occupied = false;  // ControlTask starts from the same value

  TickType_t wake = xTaskGetTickCount();
  for (;;) {
    if (button.step(digitalRead(PIN_BUTTON) == LOW, millis())) {
      sendEvent(Event::Type::BUTTON);
    }

    const bool motion = digitalRead(PIN_PIR) == HIGH;
    if (motion != occupied) {
      occupied = motion;
      sendEvent(Event::Type::PRESENCE, occupied);
    }

    vTaskDelayUntil(&wake, pdMS_TO_TICKS(INPUT_PERIOD_MS));
  }
}
