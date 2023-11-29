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

const QList<Mission> Data::missions = {};
const QList<Station> Data::stations = {};

void Data::loadMissions()
{
#ifdef QT_NO_DEBUG
    QSqlDatabase db = QSqlDatabase::addDatabase("QPSQL"); // PostgreSQL 16.1
    db.setHostName("127.0.0.1");
    db.setDatabaseName("SandBox");
    db.setPort(5432);
    db.setUserName("postgres");
    db.setPassword("1234,abcd");
#else
    QSqlDatabase db = QSqlDatabase::addDatabase("QSQLITE"); // SQLite 3.36.0
    db.setDatabaseName("../TestSandBox.db");
#endif
    if (db.open()) {
        qInfo() << "INFO: Opened database.";
    } else {
        qWarning() << "WARNING: Open database failed.";
        return;
    }

    QSqlQuery query("SELECT * FROM missions ORDER BY launch_time DESC;");

    while (query.next()) {
        int missionId = query.value("id").toInt();

        QSqlQuery queryUniquePoint;
        queryUniquePoint.prepare("SELECT name,"
                                 "       time"
                                 "  FROM unique_point"
                                 " WHERE mission_id == :id"
                                 " ORDER BY time;");
        queryUniquePoint.bindValue(":id", missionId);
        queryUniquePoint.exec();
        QList<std::tuple<QString, double>> uniquePoint;
        while (queryUniquePoint.next()) {
            uniquePoint.append(std::make_tuple(queryUniquePoint.value("name").toString(),
                                               queryUniquePoint.value("time").toDouble()));
        }

        QSqlQuery queryTaskSegment;
        queryTaskSegment.prepare("SELECT stations.name AS station_name,"
                                 "       equipments.name AS equipment_name,"
                                 "       start_time,"
                                 "       stop_time"
                                 "  FROM task_segment,"
                                 "       stations,"
                                 "       equipments"
                                 " WHERE task_segment.mission_id == :id AND "
                                 "       stations.id == task_segment.station_id AND "
                                 "       equipments.id == task_segment.equipment_id"
                                 " ORDER BY start_time;");
        queryTaskSegment.bindValue(":id", missionId);
        queryTaskSegment.exec();
        QList<std::tuple<QString, QString, double, double>> taskSegment;
        while (queryTaskSegment.next()) {
            taskSegment.append(std::make_tuple(queryTaskSegment.value("station_name").toString(),
                                               queryTaskSegment.value("equipment_name").toString(),
                                               queryTaskSegment.value("start_time").toDouble(),
                                               queryTaskSegment.value("stop_time").toDouble()));
        }

        const_cast<QList<Mission> &>(Data::missions)
            .append(Mission(query.value("brief").toString(),
                            query.value("code").toString(),
                            query.value("mark").toString(),
                            query.value("rocket_model").toString(),
                            query.value("coordinate").toString(),
                            query.value("method").toString(),
                            query.value("launch_point").toString(),

                            query.value("launch_azimuth").toDouble(),
                            query.value("launch_longitude").toDouble(),
                            query.value("launch_latitude").toDouble(),
                            query.value("launch_altitude").toDouble(),

                            QDateTime::fromSecsSinceEpoch(query.value("launch_time").toLongLong()),
                            uniquePoint,
                            taskSegment));
    }
}

void Data::loadStations()
{
    QSqlQuery query("SELECT * FROM stations;");

    while (query.next()) {
        const_cast<QList<Station> &>(Data::stations)
            .append(Station(query.value("name").toString(),
                            query.value("longitude").toDouble(),
                            query.value("latitude").toDouble()));
    }
}
