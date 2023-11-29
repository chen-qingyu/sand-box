#include "data.h"

#include <QSqlDatabase>
#include <QSqlQuery>

Mission::Mission(const QString &brief,
                 const QString &code,
                 const QString &mark,
                 const QString &rocket_model,
                 const QString &coordinate,
                 const QString &method,
                 const QString &launch_point,
                 double launch_azimuth,
                 double launch_longitude,
                 double launch_latitude,
                 double launch_altitude,
                 QDateTime launch_time,
                 const QList<std::tuple<QString, double>> &unique_point,
                 const QList<std::tuple<QString, QString, double, double>> &task_segment)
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

Station::Station(const QString &name, double longitude, double latitude)
    : name(name)
    , longitude(longitude)
    , latitude(latitude)
{}

EquipmentData::EquipmentData(double T, double A, double E, double AGC, double SNR)
    : T(T)
    , A(A)
    , E(E)
    , AGC(AGC)
    , SNR(SNR)
{}

const QList<Mission> Data::missions = {};
const QList<Station> Data::stations = {};
const QList<EquipmentData> Data::equipmentData = {};
