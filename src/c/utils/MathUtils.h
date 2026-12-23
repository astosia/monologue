#pragma once
#include <pebble.h>

// Every angle is in Pebble's units: TRIG_MAX_ANGLE is a full turn, 0 is 3 o'clock
uint32_t isqrt(uint32_t n);
GPoint polar_to_point(int angle, int distance);
GPoint add_points(GPoint a, GPoint b);
GPoint polar_to_point_offset(GPoint offset, int angle, int distance);

GPoint angle_to_rect_edge(GPoint center, int angle, GRect r);
GPoint angle_to_rounded_rect_edge(GPoint center, int angle, int half_w, int half_h, int r);
GPoint point_from_edge(GPoint origin, int angle, GRect r, int inset);
