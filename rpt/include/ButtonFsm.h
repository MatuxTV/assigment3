#pragma once
#include <stdint.h>

// ============================================================
//  Button debounce. No hardware access: testable on the PC.
//
//  RELEASED --down for DEBOUNCE--> PRESSED --up for DEBOUNCE--> RELEASED
// ============================================================
class ButtonFsm {
public:
  explicit ButtonFsm(uint32_t debounceMs) : debounceMs_(debounceMs) {}

  // down: is the contact closed right now? Returns true once per press.
  bool step(bool down, uint32_t now) {
    if (down == pressed_) {
      since_ = now;  // stable: nothing to confirm
      return false;
    }
    if (now - since_ < debounceMs_) return false;
    pressed_ = down;
    since_ = now;
    return pressed_;
  }

private:
  const uint32_t debounceMs_;
  bool pressed_ = false;
  uint32_t since_ = 0;
};
