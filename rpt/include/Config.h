#pragma once
#include <stdint.h>

// ============================================================
//  Room Physical Twin - configuration
//
//  The ONLY file to touch when the wiring or the timing changes.
// ============================================================

// ---------- PINS (GPIO numbers) -----------------------------
//  Avoid 0, 2, 5, 12, 15 (boot straps), 6-11 (flash), 1/3 (serial).
//constexpr uint8_t PIN_LED    = 25;  // room light, through a resistor
//constexpr uint8_t PIN_BUTTON = 26;  // light switch, to GND (INPUT_PULLUP)
//constexpr uint8_t PIN_PIR    = 27;  // presence detector, digital out
//constexpr uint8_t PIN_SERVO  = 13;  // door lock, signal wire
//constexpr uint8_t PIN_TEMP   = 34;  // temperature sensor, analog
//constexpr uint8_t PIN_LDR    = 35;  // light detector, analog

constexpr uint8_t PIN_LED    = 2;  // room light, through a resistor
constexpr uint8_t PIN_BUTTON = 6;  // light switch, to GND (INPUT_PULLUP)
constexpr uint8_t PIN_PIR    = 13;  // presence detector, digital out
constexpr uint8_t PIN_SERVO  = 18;  // door lock, signal wire
constexpr uint8_t PIN_TEMP   = 4;  // temperature sensor, analog
constexpr uint8_t PIN_LDR    = 5;  // light detector, analog

// With WiFi on, only ADC1 (GPIO 1-10 on the ESP32-S3) can be read.
// If you use a different chip, change this range along with the pins.
constexpr bool isAdc1Pin(uint8_t pin) { return pin >= 1 && pin <= 10; }
static_assert(isAdc1Pin(PIN_TEMP), "PIN_TEMP must be an ADC1 pin");
static_assert(isAdc1Pin(PIN_LDR),  "PIN_LDR must be an ADC1 pin");

// ---------- network -----------------------------------------
//  Values for Wokwi: its virtual WiFi, and "this PC" as broker.
//  On a real board: your own 2.4 GHz WiFi and the IP of the PC.
//  (WIFI_CHANNEL 0 = search; 6 makes Wokwi connect faster)
constexpr char     WIFI_SSID[]     = "Robi";
constexpr char     WIFI_PASSWORD[] = "PASSWORD";
constexpr int      WIFI_CHANNEL    = 0;
constexpr char     MQTT_HOST[]     = "172.20.10.10";
constexpr uint16_t MQTT_PORT       = 1883;

// ---------- temperature sensor ------------------------------
//  Wokwi has no LM35/TMP36, so the simulation uses an NTC.
enum class TempSensor { NTC, LM35, TMP36 };
constexpr TempSensor TEMP_SENSOR = TempSensor::LM35;
constexpr float NTC_BETA = 3950.0f;  // 10k NTC with a 10k resistor

// ---------- light detector ----------------------------------
//  Raw reading 0-4095. On the real board a smaller number means LESS
//  light: about 2900 in a lit room, below 1100 with the sensor covered.
//  (The Wokwi photoresistor module works the other way round.)
constexpr uint16_t LDR_DARK_BELOW = 1800;

// ---------- door servo --------------------------------------
constexpr uint8_t DOOR_LOCKED_DEG   = 0;
constexpr uint8_t DOOR_UNLOCKED_DEG = 90;

// ---------- light automation --------------------------------
constexpr uint32_t T1_MS = 5000;  // nobody inside for T1 -> light off
constexpr uint32_t T2_MS = 1000;   // someone inside + dark for T2 -> light on

// ---------- periods -----------------------------------------
constexpr uint32_t INPUT_PERIOD_MS     = 20;
constexpr uint32_t ENV_PERIOD_MS       = 1000;
constexpr uint32_t TELEMETRY_PERIOD_MS = 5000;
constexpr uint32_t STATE_REFRESH_MS    = 10000;  // resend room/state even if unchanged
constexpr uint32_t DEBOUNCE_MS         = 40;
constexpr uint32_t CONTROL_PERIOD_MS   = 100;    // timers are checked at least this often
constexpr uint32_t COMM_PERIOD_MS      = 20;
constexpr uint32_t MQTT_RETRY_MS       = 3000;

// ---------- serial ------------------------------------------
constexpr uint32_t SERIAL_BAUD = 115200;
