#ifndef MISSION_H
#define MISSION_H

#include <ctime>
#include <string>
#include <tuple>
#include <vector>

using std::string;
using std::tuple;
using std::vector;

struct Mission
{
    enum { // the colum
        COL_BRIEF = -1,
        COL_CODE = 0,
        COL_MARK,
        COL_ROCKET_MODEL,
        COL_COORDINATE,
        COL_METHOD,
        COL_LAUNCH_POINT,
        COL_LAUNCH_AZIMUTH,
        COL_LAUNCH_LONGITUDE,
        COL_LAUNCH_LATITUDE,
        COL_LAUNCH_ALTITUDE,
        COL_LAUNCH_TIME,
    };

    string brief;                                               // 任务简介
    string code;                                                // 任务代号
    string mark;                                                // 任务标志
    string rocket_model;                                        // 火箭型号
    string coordinate;                                          // 坐标系
    string method;                                              // 通信方式
    string launch_point;                                        // 发射点
    double launch_azimuth;                                      // 发射方位角
    double launch_longitude;                                    // 发射点经度
    double launch_latitude;                                     // 发射点纬度
    double launch_altitude;                                     // 发射点高度（海拔）
    std::time_t launch_time;                                    // 发射时间 A number of seconds after the start, in UTC, of the year 1970.
    vector<tuple<string, double>> unique_point;                 // 特征点 [{参数名称, 装订值}, ...]
    vector<tuple<string, string, double, double>> task_segment; // 任务段 [{设备站点, 设备名称, 开始时间, 结束时间}, ...]

    explicit Mission(const string& brief,
                     const string& code,
                     const string& mark,
                     const string& rocket_model,
                     const string& coordinate,
                     const string& method,
                     const string& launch_point,
                     double launch_azimuth,
                     double launch_longitude,
                     double launch_latitude,
                     double launch_altitude,
                     std::time_t launch_time,
                     const vector<tuple<string, double>>& unique_point = {},
                     const vector<tuple<string, string, double, double>>& task_segment = {});
};

#endif // MISSION_H
