#include "satellitesimulation.h"
#include "ui_satellitesimulation.h"

#include <Python.h>

#include <QDateTime>
#include <QFile>

#include "tool.h"

SatelliteSimulation::SatelliteSimulation(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::SatelliteSimulation)
    , timer_(new QTimer(this))
{
    ui->setupUi(this);

    Py_Initialize();

    timer_->start(1000);
    connect(timer_, &QTimer::timeout, this, &SatelliteSimulation::displayPosition);
}

SatelliteSimulation::~SatelliteSimulation()
{
    Py_Finalize();
    delete ui;
}

void SatelliteSimulation::displayPosition()
{
    double stationLon = 112.566;           // 站点经度
    double stationLat = 37.779;            // 站点纬度
    QString satelliteName = "ISS (ZARYA)"; // 卫星名称

    PyRun_SimpleString("import skyfield.api as sf");
    PyRun_SimpleString("satellites = sf.load.tle_file('../tle.txt')");
    PyRun_SimpleString("by_name = {sat.name: sat for sat in satellites}");
    PyRun_SimpleString(QString("satellite = by_name['%1']").arg(satelliteName).toLatin1());
    PyRun_SimpleString("t = sf.load.timescale().now()");
    PyRun_SimpleString("lla = sf.wgs84.geographic_position_of(satellite.at(t))");
    PyRun_SimpleString(QString("taiyuan = sf.wgs84.latlon(%1, %2)").arg(stationLat).arg(stationLon).toLatin1());
    PyRun_SimpleString("E, A, D = (satellite - taiyuan).at(t).altaz()");
    PyRun_SimpleString("with open('./data.txt', 'w') as f: f.write(f'{lla.longitude.degrees}, {lla.latitude.degrees}, {lla.elevation.km}, {A.degrees}, {E.degrees}, {D.km}')");

    QFile file("data.txt");
    file.open(QIODevice::ReadOnly);
    auto s = QString(file.readLine()).split(", ");
    file.close();

    qDebug() << "当前时刻： " << QDateTime::currentDateTime().toString(Tool::DATETIME_FORMAT);
    qDebug() << "站点经度:" << stationLon << ", 站点纬度:" << stationLat;
    qDebug() << "卫星名称:" << satelliteName << ", 卫星经度:" << s[0] << ", 卫星纬度:" << s[1] << ", 卫星高度:" << s[2] << " km";
    qDebug() << "站点对卫星方位角:" << s[3] << ", 站点对卫星俯仰角:" << s[4] << ", 站点对卫星距离:" << s[5] << " km\n";
}
