#include "mainwindow.h"
#include "ui_mainwindow.h"

#include <QDateTime>
#include <QDir>
#include <QPushButton>
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QTimer>

#include "missionselection.h"
#include "parametercheck.h"

MainWindow::MainWindow(QWidget *parent)
    : QMainWindow(parent)
    , ui(new Ui::MainWindow)
    , timer_(new QTimer(this))
{
    ui->setupUi(this);

    this->showFullScreen();

    timer_->start(1000);
    connect(timer_, &QTimer::timeout, this, [&]() { ui->labelDatetime->setText(QDateTime::currentDateTime().toString("yyyy.MM.dd hh:mm:ss")); });

    loadMissions();

    ui->display->addWidget(new MissionSelection());
    ui->display->addWidget(new ParameterCheck());

    connect(ui->btn_1, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(0); });
    connect(ui->btn_2, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(1); });
    
    connect(static_cast<MissionSelection *>(ui->display->widget(0)), &MissionSelection::selected, this, [&]() { ui->display->setCurrentIndex(1); });
    connect(static_cast<MissionSelection *>(ui->display->widget(0)), &MissionSelection::selected, static_cast<ParameterCheck *>(ui->display->widget(1)), &ParameterCheck::display);
}

MainWindow::~MainWindow()
{
    delete ui;
}

QList<Mission> MainWindow::missions_ = {};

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
    QString path = "../database/";
    if (!QDir(path).exists()) {
        QDir().mkdir(path);
    }
    db.setDatabaseName("../database/SandBox.db");
#endif
    if (db.open()) {
        qInfo() << "INFO: Opened database.";
    } else {
        qWarning() << "WARNING: Open database failed.";
        return;
    }

    QSqlQuery query;
    query.exec("select * from missions order by launch_time;");

    while (query.next()) {
        missions_.append(Mission(query.value("brief").toString().toStdString(),
                                 query.value("code").toString().toStdString(),
                                 query.value("mark").toString().toStdString(),
                                 query.value("rocket_model").toString().toStdString(),
                                 query.value("coordinate").toString().toStdString(),
                                 query.value("method").toString().toStdString(),
                                 query.value("launch_point").toString().toStdString(),

                                 query.value("launch_azimuth").toDouble(),
                                 query.value("launch_longitude").toDouble(),
                                 query.value("launch_latitude").toDouble(),
                                 query.value("launch_altitude").toDouble(),

                                 query.value("launch_time").toLongLong()));
    }
}
