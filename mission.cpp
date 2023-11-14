#include "mission.h"

Mission::Mission(const string &brief,
                 const string &code,
                 const string &mark,
                 const string &rocket_model,
                 const string &coordinate,
                 const string &method,
                 const string &launch_point,
                 double launch_azimuth,
                 double launch_longitude,
                 double launch_latitude,
                 double launch_altitude,
                 std::time_t launch_time,
                 const vector<tuple<string, double>> &unique_point,
                 const vector<tuple<string, string, double, double>> &task_segment)
    : brief(brief)
    , code(code)
    , mark(mark)
    , rocket_model(rocket_model)
    , coordinate(coordinate)
    , method(method)
    , launch_point(launch_point)
    , launch_azimuth(launch_azimuth)
    , launch_longitude(launch_longitude)
    , launch_latitude(launch_latitude)
    , launch_altitude(launch_altitude)
    , launch_time(launch_time)
    , unique_point(unique_point)
    , task_segment(task_segment)
{}
