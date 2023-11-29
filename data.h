#ifndef DATA_H
#define DATA_H

#include <QDateTime>
#include <QList>
#include <QString>
#include <tuple>

struct Mission
{
    QString brief;                                                     // 任务简介
    QString code;                                                      // 任务代号
    QString mark;                                                      // 任务标志
    QString rocket_model;                                              // 火箭型号
    QString coordinate;                                                // 坐标系
    QString method;                                                    // 通信方式
    QString launch_point;                                              // 发射点
    double launch_azimuth;                                             // 发射方位角
    double launch_longitude;                                           // 发射点经度
    double launch_latitude;                                            // 发射点纬度
    double launch_altitude;                                            // 发射点高度（海拔）
    QDateTime launch_time;                                             // 发射时间
    QList<std::tuple<QString, double>> unique_point;                   // 特征点 [{参数名称, 装订值}, ...]
    QList<std::tuple<QString, QString, double, double>> task_segment;  // 任务段 [{设备站点, 设备名称, 开始时间, 结束时间}, ...]

    explicit Mission(const QString& brief,
                     const QString& code,
                     const QString& mark,
                     const QString& rocket_model,
                     const QString& coordinate,
                     const QString& method,
                     const QString& launch_point,
                     double launch_azimuth,
                     double launch_longitude,
                     double launch_latitude,
                     double launch_altitude,
                     QDateTime launch_time,
                     const QList<std::tuple<QString, double>>& unique_point = {},
                     const QList<std::tuple<QString, QString, double, double>>& task_segment = {});
};

struct Station
{
    QString name;     // 站点名称
    double longitude; // 站点经度
    double latitude;  // 站点纬度

    explicit Station(const QString& name, double longitude, double latitude);
};

struct EquipmentData
{
    double T;   // 相对时间
    double A;   // 方位角
    double E;   // 俯仰角
    double AGC; // 电平
    double SNR; // 信噪比

    explicit EquipmentData(double T, double A, double E, double AGC, double SNR);
};

struct Data
{
    const static QList<Mission> missions;
    const static QList<Station> stations;
    const static QList<EquipmentData> equipmentData;
};

#endif // DATA_H
