#pragma once
#include <stdint.h>

// ============================================================
//  Room light. No hardware access: testable on the PC.
//
//  OFF          light off, room empty
//  OFF_OCCUPIED light off, someone inside:
//                 after T2, as soon as it is dark      -> ON
//  OFF_MANUAL   switched off by a user with someone inside: the
//               automation waits until the room has been empty for T1 -> OFF
//  ON           light on, someone inside
//  ON_EMPTY     light on, room empty:   after T1       -> OFF
//
//  A user command (button or dashboard) wins in every state:
//    on  -> ON (ON_EMPTY if nobody is inside)
//    off -> OFF_MANUAL (OFF if nobody is inside)
// ============================================================
class LightFsm {
public:
  enum class State : uint8_t { OFF, OFF_OCCUPIED, OFF_MANUAL, ON, ON_EMPTY };

  LightFsm(uint32_t t1Ms, uint32_t t2Ms) : t1_(t1Ms), t2_(t2Ms) {}

  State state() const { return state_; }
  bool isOn() const { return state_ == State::ON || state_ == State::ON_EMPTY; }

  void command(bool on, bool occupied, uint32_t now) {
    if (on) {
      if (!isOn()) enter(occupied ? State::ON : State::ON_EMPTY, now);
    } else {
      enter(occupied ? State::OFF_MANUAL : State::OFF, now);
    }
  }

  void step(bool occupied, bool dark, uint32_t now) {
    const uint32_t elapsed = now - since_;
    switch (state_) {
      case State::OFF:
        if (occupied) enter(State::OFF_OCCUPIED, now);
        break;
      case State::OFF_OCCUPIED:
        if (!occupied) enter(State::OFF, now);
        else if (dark && elapsed >= t2_) enter(State::ON, now);
        break;
      case State::OFF_MANUAL:
        if (occupied) since_ = now;
        else if (elapsed >= t1_) enter(State::OFF, now);
        break;
      case State::ON:
        if (!occupied) enter(State::ON_EMPTY, now);
        break;
      case State::ON_EMPTY:
        if (occupied) enter(State::ON, now);
        else if (elapsed > t1_) enter(State::OFF, now);
        break;
    }
  }

private:
  void enter(State s, uint32_t now) { state_ = s; since_ = now; }

  const uint32_t t1_, t2_;
  State state_ = State::OFF;
  uint32_t since_ = 0;
};
