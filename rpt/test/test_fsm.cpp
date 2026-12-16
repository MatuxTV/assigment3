// Runs on the PC:  g++ -std=c++11 -Wall -I../include test_fsm.cpp -o /tmp/test_fsm && /tmp/test_fsm
#include <cstdio>
#include "ButtonFsm.h"
#include "LightFsm.h"

static int failed = 0;
#define CHECK(c) do { if (!(c)) { printf("FAIL line %d: %s\n", __LINE__, #c); failed++; } } while (0)

typedef LightFsm::State S;
const uint32_t T1 = 10000, T2 = 2000;

// Runs the FSM for `ms`, the way ControlTask does.
static void run(LightFsm& f, bool occupied, bool dark, uint32_t& now, uint32_t ms) {
  for (const uint32_t start = now; now - start < ms;) { now += 100; f.step(occupied, dark, now); }
}

int main() {
  { // dark + someone for T2 -> on; empty for T1 -> off
    LightFsm f(T1, T2); uint32_t t = 0;
    run(f, true, true, t, 1900); CHECK(!f.isOn());
    run(f, true, true, t, 300);  CHECK(f.isOn());
    run(f, false, true, t, 9900); CHECK(f.isOn());
    run(f, false, true, t, 500);  CHECK(!f.isOn());
  }
  { // enough light -> stays off; on as soon as it gets dark
    LightFsm f(T1, T2); uint32_t t = 0;
    run(f, true, false, t, 60000); CHECK(!f.isOn());
    run(f, true, true, t, 100);    CHECK(f.isOn());
  }
  { // leaving before T2 restarts the count
    LightFsm f(T1, T2); uint32_t t = 0;
    run(f, true, true, t, 1500); run(f, false, true, t, 200); run(f, true, true, t, 1500);
    CHECK(!f.isOn());
  }
  { // coming back before T1 keeps it on and restarts the count
    LightFsm f(T1, T2); uint32_t t = 0;
    f.command(true, true, t);
    run(f, false, true, t, 8000); run(f, true, true, t, 500); run(f, false, true, t, 8000);
    CHECK(f.isOn());
  }
  { // brightness does not turn off a light that is on (it sees its own LED)
    LightFsm f(T1, T2); uint32_t t = 0;
    run(f, true, true, t, 3000); run(f, true, false, t, 30000); CHECK(f.isOn());
  }
  { // switched off by hand: no automation until the room has been empty for T1
    LightFsm f(T1, T2); uint32_t t = 0;
    run(f, true, true, t, 3000); f.command(false, true, t);
    run(f, true, true, t, 30000); CHECK(f.state() == S::OFF_MANUAL);
    run(f, false, true, t, 5000); run(f, true, true, t, 5000); CHECK(!f.isOn());
    run(f, false, true, t, 10200); CHECK(f.state() == S::OFF);
    run(f, true, true, t, 2500); CHECK(f.isOn());
  }
  { // switched on by hand in an empty room -> off after T1; repeating "on" does not extend it
    LightFsm f(T1, T2); uint32_t t = 0;
    f.command(true, false, t); CHECK(f.isOn());
    run(f, false, false, t, 6000); f.command(true, false, t);
    run(f, false, false, t, 4500); CHECK(!f.isOn());
  }
  { // millis() overflow
    LightFsm f(T1, T2); uint32_t t = 0xFFFFFFFFu - 1000;
    run(f, true, true, t, 1900); CHECK(!f.isOn());
    run(f, true, true, t, 300); CHECK(f.isOn());
  }
  { // button: bounces ignored, one event per press
    ButtonFsm b(40); int n = 0; uint32_t t = 1000;
    b.step(false, t);
    for (int i = 0; i < 6; i++) n += b.step(i % 2 == 0, t += 10);
    CHECK(n == 0);
    for (int i = 0; i < 50; i++) n += b.step(true, t += 20);
    CHECK(n == 1);
    for (int i = 0; i < 5; i++) n += b.step(false, t += 20);
    for (int i = 0; i < 5; i++) n += b.step(true, t += 20);
    CHECK(n == 2);
  }
  puts(failed ? "FAILED" : "all tests passed");
  return failed != 0;
}
