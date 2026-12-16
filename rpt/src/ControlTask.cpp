// The brain: the only task that decides, and that drives the LED and the servo.
#include "Config.h"
#include "LightFsm.h"
#include "Tasks.h"

// The door servo is driven by the built-in PWM (LEDC): 50 Hz, pulse 544-2400 us.
constexpr uint8_t SERVO_CHANNEL = 0;
constexpr uint8_t SERVO_BITS = 14;

static void writeDoor(uint8_t degrees) {
  const uint32_t pulseUs = 544 + degrees * (2400 - 544) / 180;
  ledcWrite(SERVO_CHANNEL, pulseUs * (1UL << SERVO_BITS) / 20000);
}

void controlTask(void*) {
  pinMode(PIN_LED, OUTPUT);
  ledcSetup(SERVO_CHANNEL, 50, SERVO_BITS);
  ledcAttachPin(PIN_SERVO, SERVO_CHANNEL);

  LightFsm light(T1_MS, T2_MS);
  bool occupied = false;
  bool dark = false;
  bool locked = true;

  RoomState shown{};
  bool report = true;  // send the state to CommTask even if unchanged

  for (;;) {
    Event e;
    if (xQueueReceive(events, &e, pdMS_TO_TICKS(CONTROL_PERIOD_MS)) == pdTRUE) {
      switch (e.type) {
        case Event::Type::PRESENCE: occupied = e.on; break;
        case Event::Type::DARKNESS: dark = e.on; break;
        case Event::Type::BUTTON:
          light.command(!light.isOn(), occupied, millis());
          break;
        case Event::Type::LIGHT_COMMAND:
          light.command(e.on, occupied, millis());
          report = true;
          break;
        case Event::Type::DOOR_COMMAND:
          locked = e.on;
          report = true;
          break;
      }
    }
    light.step(occupied, dark, millis());

    const RoomState now{light.isOn(), locked, occupied};
    const bool changed = now.lightOn != shown.lightOn || now.doorLocked != shown.doorLocked ||
                         now.occupied != shown.occupied;
    if (!changed && !report) continue;

    digitalWrite(PIN_LED, now.lightOn ? HIGH : LOW);
    writeDoor(now.doorLocked ? DOOR_LOCKED_DEG : DOOR_UNLOCKED_DEG);
    xQueueOverwrite(stateMailbox, &now);
    Serial.printf("[control] light=%s door=%s occupied=%s\n", now.lightOn ? "on" : "off",
                  now.doorLocked ? "locked" : "unlocked", now.occupied ? "yes" : "no");
    shown = now;
    report = false;
  }
}
