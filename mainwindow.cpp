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

    loadMissions();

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
        int missionId = query.value("id").toInt();

        QSqlQuery queryUniquePoint(QString("SELECT * FROM unique_point WHERE mission_id == %1 ORDER BY time;").arg(missionId));
        QList<std::tuple<QString, double>> uniquePoint;
        while (queryUniquePoint.next()) {
            uniquePoint.append(std::make_tuple(queryUniquePoint.value("name").toString(), queryUniquePoint.value("time").toDouble()));
        }

        QSqlQuery queryTaskSegment(QString("SELECT * FROM task_segment WHERE mission_id == %1 ORDER BY start_time;").arg(missionId));
        QList<std::tuple<QString, QString, double, double>> taskSegment;
        while (queryTaskSegment.next()) {
            taskSegment.append(std::make_tuple(queryTaskSegment.value("station_name").toString(),
                                               queryTaskSegment.value("equipment_name").toString(),
                                               queryTaskSegment.value("start_time").toDouble(),
                                               queryTaskSegment.value("stop_time").toDouble()));
        }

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

                                      QDateTime::fromSecsSinceEpoch(query.value("launch_time").toLongLong()),
                                      uniquePoint,
                                      taskSegment));
    }

    query.exec("SELECT * FROM stations;");

    while (query.next()) {
        Data::stations.append(Station(query.value("name").toString(), query.value("longitude").toDouble(), query.value("latitude").toDouble()));
    }
}
