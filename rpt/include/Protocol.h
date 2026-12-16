#pragma once
// MQTT contract, see doc/protocol.md. Keep in sync with rdt/src/contract.ts.

namespace topic {
constexpr char STATE[]     = "room/state";
constexpr char TELEMETRY[] = "room/telemetry";
constexpr char CMD[]       = "room/cmd";
constexpr char STATUS[]    = "room/status";
}

namespace key {
constexpr char LIGHT[]       = "light";
constexpr char DOOR[]        = "door";
constexpr char OCCUPIED[]    = "occupied";
constexpr char TEMPERATURE[] = "temperature";
}

namespace value {
constexpr char ON[]       = "on";
constexpr char OFF[]      = "off";
constexpr char LOCKED[]   = "locked";
constexpr char UNLOCKED[] = "unlocked";
constexpr char ONLINE[]   = "online";
constexpr char OFFLINE[]  = "offline";
}
