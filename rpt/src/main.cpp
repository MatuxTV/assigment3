#include "Config.h"
#include "Tasks.h"

QueueHandle_t events;
QueueHandle_t stateMailbox;
QueueHandle_t temperatureMailbox;

void setup() {
  Serial.begin(SERIAL_BAUD);

  events = xQueueCreate(16, sizeof(Event));
  stateMailbox = xQueueCreate(1, sizeof(RoomState));
  temperatureMailbox = xQueueCreate(1, sizeof(float));

  //          function     name       stack  arg      priority
  xTaskCreate(controlTask, "control", 4096, nullptr, 3, nullptr);
  xTaskCreate(inputTask,   "input",   3072, nullptr, 2, nullptr);
  xTaskCreate(envTask,     "env",     3072, nullptr, 1, nullptr);
  xTaskCreate(commTask,    "comm",    8192, nullptr, 1, nullptr);
}

void loop() {
  vTaskDelete(nullptr);  // everything runs in the tasks above
}
