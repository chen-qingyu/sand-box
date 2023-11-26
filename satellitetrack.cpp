#include "satellitetrack.h"
#include "ui_satellitetrack.h"

// To Avoid conflicts with qt macro definition, you need `#undef slots` and `#define slots Q_SLOTS` around L355 in object.h
#include <Python.h>

#include <QDateTime>
#include <QFile>

#include "data.h"
#include "tool.h"

SatelliteTrack::SatelliteTrack(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::SatelliteTrack)
    , timer_(new QTimer(this))
{
    ui->setupUi(this);

    for (int i = 0; i < Data::stations.size(); ++i) {
        ui->comboStation->addItem(Data::stations[i].name, i);
    }

    Py_Initialize();
    PyRun_SimpleString("import skyfield.api as sf");
    PyRun_SimpleString("satellites = sf.load.tle_file('../tle.txt')");
    PyRun_SimpleString("by_name = {sat.name: sat for sat in satellites}");
    PyRun_SimpleString("with open('./sat_name.txt', 'w') as f: f.write(', '.join([sat.name for sat in satellites]))");

    QFile file("sat_name.txt");
    file.open(QIODevice::ReadOnly);
    QStringList sat_name = QString(file.readLine()).split(", ");
    file.close();
    ui->comboSatellite->addItems(sat_name);

    connect(ui->btnStart, &QPushButton::clicked, this, [&]() {
        timer_->start(1000);
        displayPosition();
        ui->btnStart->setEnabled(false);
        ui->btnStop->setEnabled(true);
        ui->comboStation->setEnabled(false);
        ui->comboSatellite->setEnabled(false);
    });
    connect(ui->btnStop, &QPushButton::clicked, this, [&]() {
        timer_->stop();
        ui->btnStart->setEnabled(true);
        ui->btnStop->setEnabled(false);
        ui->comboStation->setEnabled(true);
        ui->comboSatellite->setEnabled(true);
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
    int stationId = ui->comboStation->currentData().toInt();
    QString satelliteName = ui->comboSatellite->currentText();

    PyRun_SimpleString(QString("satellite = by_name['%1']").arg(satelliteName).toLatin1());
    PyRun_SimpleString("t = sf.load.timescale().now()");
    PyRun_SimpleString("lla = sf.wgs84.geographic_position_of(satellite.at(t))");
    PyRun_SimpleString(QString("station = sf.wgs84.latlon(%1, %2)").arg(Data::stations[stationId].latitude).arg(Data::stations[stationId].longitude).toLatin1());
    PyRun_SimpleString("E, A, D = (satellite - station).at(t).altaz()");
    PyRun_SimpleString("with open('./geo_info.txt', 'w') as f: f.write(f'{lla.longitude.degrees}, {lla.latitude.degrees}, {lla.elevation.km}, {A.degrees}, {E.degrees}, {D.km}')");

    QFile file("geo_info.txt");
    file.open(QIODevice::ReadOnly);
    QStringList geo_info = QString(file.readLine()).split(", ");
    file.close();

    ui->plainText->appendPlainText(QString("当前时刻： %1").arg(QDateTime::currentDateTime().toString(Tool::DATETIME_FORMAT)));
    ui->plainText->appendPlainText(
        QString("站点名称: %1, 站点经度: %2, 站点纬度: %3").arg(Data::stations[stationId].name).arg(Data::stations[stationId].longitude).arg(Data::stations[stationId].latitude));
    ui->plainText->appendPlainText(QString("卫星名称: %1, 卫星经度: %2, 卫星纬度: %3, 卫星高度: %4 km").arg(satelliteName, geo_info[0], geo_info[1], geo_info[2]));
    ui->plainText->appendPlainText(QString("站点对卫星方位角: %1, 站点对卫星俯仰角: %2, 站点对卫星距离: %3 km").arg(geo_info[3], geo_info[4], geo_info[5]));
    ui->plainText->appendPlainText("\n");
}
