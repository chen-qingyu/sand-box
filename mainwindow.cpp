#include "mainwindow.h"
#include "ui_mainwindow.h"

#include <QDateTime>
#include <QPushButton>
#include <QTimer>

#include "data.h"
#include "tool.h"

#include "dataquery.h"
#include "missionselection.h"
#include "missionsimulation.h"
#include "parameterquery.h"
#include "predictiveevaluation.h"
#include "riskanalysis.h"
#include "satellitetrack.h"
#include "stationinformation.h"
#include "voltageprediction.h"

MainWindow::MainWindow(QWidget *parent)
    : QMainWindow(parent)
    , ui(new Ui::MainWindow)
    , timer_(new QTimer(this))
{
    ui->setupUi(this);

    //    this->showFullScreen();

    timer_->start(1000);
    connect(timer_, &QTimer::timeout, this, [&]() { ui->labelDatetime->setText(QDateTime::currentDateTime().toString(Tool::DATETIME_FORMAT)); });

    Data::loadData();

    QList<QPair<QWidget *, QPushButton *>> scenes = {
        {new MissionSelection(), ui->btn_1},
        {new ParameterQuery(), ui->btn_2},
        {new DataQuery(), ui->btn_3},
        {new RiskAnalysis(), ui->btn_4},
        {new VoltagePrediction(), ui->btn_5},
        {new StationInformation(), ui->btn_6},
        {new MissionSimulation(), ui->btn_7},
        {new PredictiveEvaluation(), ui->btn_8},
        {new SatelliteTrack(), ui->btn_9},
    };

    for (int i = 0; i < scenes.size(); i++) {
        ui->display->addWidget(scenes[i].first);
        connect(scenes[i].second, &QPushButton::clicked, this, [&, i]() { ui->display->setCurrentIndex(i); });
    }

    connect(static_cast<MissionSelection *>(scenes[0].first), &MissionSelection::selected, this, [&]() { ui->display->setCurrentIndex(1); });
    connect(static_cast<MissionSelection *>(scenes[0].first), &MissionSelection::selected, static_cast<ParameterQuery *>(scenes[1].first), &ParameterQuery::display);
}

MainWindow::~MainWindow()
{
    delete ui;
}
