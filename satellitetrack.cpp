#include "satellitetrack.h"
#include "ui_satellitetrack.h"

// To Avoid conflicts with qt macro definition, you need `#undef slots` and `#define slots Q_SLOTS` around L355 in object.h
#include <Python.h>

#include <QDateTime>
#include <QFile>

#include "tool.h"

SatelliteTrack::SatelliteTrack(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::SatelliteTrack)
    , timer_(new QTimer(this))
{
    ui->setupUi(this);

    Py_Initialize();

    connect(ui->btnStart, &QPushButton::clicked, this, [&]() {
        timer_->start(1000);
        displayPosition();
        ui->btnStart->setEnabled(false);
        ui->btnStop->setEnabled(true);
    });
    connect(ui->btnStop, &QPushButton::clicked, this, [&]() {
        timer_->stop();
        ui->btnStart->setEnabled(true);
        ui->btnStop->setEnabled(false);
    });
    connect(ui->btnClear, &QPushButton::clicked, ui->plainText, &QPlainTextEdit::clear);
    connect(timer_, &QTimer::timeout, this, &SatelliteTrack::displayPosition);
}

SatelliteTrack::~SatelliteTrack()
{
    Py_Finalize();
    delete ui;
}

void SatelliteTrack::displayPosition()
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
    QStringList s = QString(file.readLine()).split(", ");
    file.close();

    ui->plainText->appendPlainText(QString("当前时刻： %1").arg(QDateTime::currentDateTime().toString(Tool::DATETIME_FORMAT)));
    ui->plainText->appendPlainText(QString("站点经度: %1, 站点纬度: %2").arg(stationLon).arg(stationLat));
    ui->plainText->appendPlainText(QString("卫星名称: %1, 卫星经度: %2, 卫星纬度: %3, 卫星高度: %4 km").arg(satelliteName, s[0], s[1], s[2]));
    ui->plainText->appendPlainText(QString("站点对卫星方位角: %1, 站点对卫星俯仰角: %2, 站点对卫星距离: %3 km").arg(s[3], s[4], s[5]));
    ui->plainText->appendPlainText("\n");
}
