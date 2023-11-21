#include "mainwindow.h"
#include "ui_mainwindow.h"

#include <QDateTime>
#include <QPushButton>
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QTimer>

#include "data.h"
#include "tool.h"

#include "dataquery.h"
#include "missionselection.h"
#include "missionsimulation.h"
#include "parameterquery.h"
#include "predictiveevaluation.h"
#include "riskanalysis.h"
#include "satellitesimulation.h"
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

    loadMissions();

    //    QList<QPair<QPushButton *, QWidget *>> displays = {
    //        {ui->btn_1, new MissionSelection()},
    //        {ui->btn_2, new ParameterQuery()},
    //        {ui->btn_3, new DataQuery()},
    //        {ui->btn_4, new RiskAnalysis()},
    //        {ui->btn_5, new VoltagePrediction()},
    //        {ui->btn_6, new StationInformation()},
    //        {ui->btn_7, new MissionSimulation()},
    //        {ui->btn_8, new PredictiveEvaluation()},
    //        {ui->btn_9, new SatelliteSimulation()},
    //    };

    //    for (int i = 0; i < displays.size(); i++) {
    //        ui->display->addWidget(displays[i].second);
    //        connect(displays[i].first, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(i); });
    //        qDebug() << displays[i].first << displays[i].second;
    //    }

    ui->display->addWidget(new MissionSelection());
    connect(ui->btn_1, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(0); });
    ui->display->addWidget(new ParameterQuery());
    connect(ui->btn_2, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(1); });
    ui->display->addWidget(new DataQuery());
    connect(ui->btn_3, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(2); });
    ui->display->addWidget(new RiskAnalysis());
    connect(ui->btn_4, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(3); });
    ui->display->addWidget(new VoltagePrediction());
    connect(ui->btn_5, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(4); });
    ui->display->addWidget(new StationInformation());
    connect(ui->btn_6, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(5); });
    ui->display->addWidget(new MissionSimulation());
    connect(ui->btn_7, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(6); });
    ui->display->addWidget(new PredictiveEvaluation());
    connect(ui->btn_8, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(7); });
    ui->display->addWidget(new SatelliteSimulation());
    connect(ui->btn_9, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(8); });

    connect(static_cast<MissionSelection *>(ui->display->widget(0)), &MissionSelection::selected, this, [&]() { ui->display->setCurrentIndex(1); });
    connect(static_cast<MissionSelection *>(ui->display->widget(0)), &MissionSelection::selected, static_cast<ParameterQuery *>(ui->display->widget(1)), &ParameterQuery::display);
}

MainWindow::~MainWindow()
{
    delete ui;
}

void MainWindow::loadMissions()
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

    QSqlQuery query;
    query.exec("SELECT * FROM missions ORDER BY launch_time DESC;");

    while (query.next()) {
        Data::missions.append(Mission(query.value("brief").toString(),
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

                                      QDateTime::fromSecsSinceEpoch(query.value("launch_time").toLongLong())));
    }
}
