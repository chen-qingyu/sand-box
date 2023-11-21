#include "satellitesimulation.h"
#include "ui_satellitesimulation.h"

#include <Python.h>

#include <QFile>

SatelliteSimulation::SatelliteSimulation(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::SatelliteSimulation)
    , timer_(new QTimer(this))
{
    ui->setupUi(this);

    Py_Initialize();

    timer_->start(100);
    connect(timer_, &QTimer::timeout, this, &SatelliteSimulation::displayPosition);
}

SatelliteSimulation::~SatelliteSimulation()
{
    Py_Finalize();
    delete ui;
}

void SatelliteSimulation::displayPosition()
{
    PyRun_SimpleString("import math, datetime, ephem");
    PyRun_SimpleString("with open('../tle.txt', 'r') as f: line1 = f.readline(); line2 = f.readline()");
    PyRun_SimpleString("sat = ephem.readtle('test', line1, line2)");
    PyRun_SimpleString("sat.compute(datetime.datetime.now(datetime.UTC))");
    PyRun_SimpleString("with open('./data.txt', 'w') as f: f.write(f'{math.degrees(sat.sublong)}, {math.degrees(sat.sublat)}')");

    QFile file("data.txt");
    file.open(QIODevice::ReadOnly);
    auto s = QString(file.readLine()).split(", ");
    file.close();

    qDebug() << "经度：" << s[0] << "纬度：" << s[1];
}
