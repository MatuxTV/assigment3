#pragma once
#include <Arduino.h>

// ============================================================
//  How the tasks talk. They share no variables, only queues:
//
//    InputTask --+                      +-- stateMailbox ------> CommTask
//    EnvTask  ---+-- events --> ControlTask
//    CommTask ---+
//    EnvTask  ---------------------------- temperatureMailbox -> CommTask
// ============================================================

struct Event {
  enum class Type : uint8_t {
    BUTTON,         // the light switch was pressed
    PRESENCE,       // on = someone inside
    DARKNESS,       // on = it is dark
    LIGHT_COMMAND,  // on = turn on
    DOOR_COMMAND,   // on = lock
  };
  Type type;
  bool on;
};

struct RoomState {
  bool lightOn;
  bool doorLocked;
  bool occupied;
};

extern QueueHandle_t events;              // Event, FIFO
extern QueueHandle_t stateMailbox;        // RoomState, newest only
extern QueueHandle_t temperatureMailbox;  // float, newest only

void inputTask(void*);
void envTask(void*);
void controlTask(void*);
void commTask(void*);

inline void sendEvent(Event::Type type, bool on = true) {
  const Event e{type, on};
  xQueueSend(events, &e, portMAX_DELAY);
}
