// WiFi and MQTT. The only task that uses the MQTT client, which is not thread-safe.
// Connecting may block for seconds: only this task waits, the room keeps working.
#include <ArduinoJson.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include "Config.h"
#include "Protocol.h"
#include "Tasks.h"

static WiFiClient net;
static PubSubClient mqtt(net);

static void onCommand(char*, byte* payload, unsigned int length) {
  JsonDocument cmd;
  if (deserializeJson(cmd, payload, length)) return;  // invalid: ignore

  // A missing or non-text field gives "", which matches nothing below.
  const String light = cmd[key::LIGHT] | "";
  if (light == value::ON)  sendEvent(Event::Type::LIGHT_COMMAND, true);
  if (light == value::OFF) sendEvent(Event::Type::LIGHT_COMMAND, false);

  const String door = cmd[key::DOOR] | "";
  if (door == value::LOCKED)   sendEvent(Event::Type::DOOR_COMMAND, true);
  if (door == value::UNLOCKED) sendEvent(Event::Type::DOOR_COMMAND, false);
}

static bool publishState(const RoomState& s) {
  JsonDocument doc;
  doc[key::LIGHT] = s.lightOn ? value::ON : value::OFF;
  doc[key::DOOR] = s.doorLocked ? value::LOCKED : value::UNLOCKED;
  doc[key::OCCUPIED] = s.occupied;
  char text[128];
  serializeJson(doc, text);
  return mqtt.publish(topic::STATE, text, true);
}

static void publishTemperature(float celsius) {
  char text[48];
  snprintf(text, sizeof text, "{\"%s\":%.1f}", key::TEMPERATURE, celsius);
  mqtt.publish(topic::TELEMETRY, text);
}

static bool connectBroker(const RoomState& s) {
  const String id = "room-" + WiFi.macAddress();
  if (!mqtt.connect(id.c_str(), nullptr, nullptr, topic::STATUS, 1, true, value::OFFLINE)) return false;
  mqtt.subscribe(topic::CMD, 1);
  // First the true state, then "online": the RDT must not act on an old one.
  publishState(s);
  mqtt.publish(topic::STATUS, value::ONLINE, true);
  return true;
}

void commTask(void*) {
  enum class State { WIFI_WAIT, MQTT_CONNECT, ONLINE };
  State state = State::WIFI_WAIT;

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onCommand);
  mqtt.setSocketTimeout(5);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // power saving delays the incoming commands
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD, WIFI_CHANNEL);  // reconnects by itself
  Serial.println("[comm] connecting to WiFi");

  RoomState room;
  xQueuePeek(stateMailbox, &room, portMAX_DELAY);  // ControlTask reports at startup
  uint32_t lastState = 0;
  uint32_t lastTelemetry = 0;

  for (;;) {
    const bool changed = xQueueReceive(stateMailbox, &room, 0) == pdTRUE;

    if (WiFi.status() != WL_CONNECTED && state != State::WIFI_WAIT) {
      Serial.println("[comm] WiFi lost");
      mqtt.disconnect();
      state = State::WIFI_WAIT;
    }

    switch (state) {
      case State::WIFI_WAIT:
        if (WiFi.status() == WL_CONNECTED) {
          Serial.println("[comm] WiFi connected");
          state = State::MQTT_CONNECT;
        }
        break;

      case State::MQTT_CONNECT:
        if (connectBroker(room)) {
          Serial.println("[comm] MQTT online");
          lastState = millis();
          lastTelemetry = millis() - TELEMETRY_PERIOD_MS;  // send the first one now
          state = State::ONLINE;
        } else {
          Serial.printf("[comm] MQTT failed (%d), retrying\n", mqtt.state());
          vTaskDelay(pdMS_TO_TICKS(MQTT_RETRY_MS));
        }
        break;

      case State::ONLINE: {
        if (!mqtt.loop()) {
          Serial.println("[comm] MQTT lost");
          state = State::MQTT_CONNECT;
          break;
        }
        if (changed || millis() - lastState >= STATE_REFRESH_MS) {
          publishState(room);
          lastState = millis();
        }
        float celsius;
        if (millis() - lastTelemetry >= TELEMETRY_PERIOD_MS &&
            xQueueReceive(temperatureMailbox, &celsius, 0) == pdTRUE) {
          publishTemperature(celsius);
          lastTelemetry = millis();
        }
        break;
      }
    }
    vTaskDelay(pdMS_TO_TICKS(COMM_PERIOD_MS));
  }
}
