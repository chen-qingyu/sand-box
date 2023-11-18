#include "mainwindow.h"
#include "ui_mainwindow.h"

#include <QDateTime>
#include <QDir>
#include <QPushButton>
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QTimer>

#include "data.h"
#include "tool.h"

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
    connect(timer_, &QTimer::timeout, this, [&]() { ui->labelDatetime->setText(QDateTime::currentDateTime().toString(Tool::datetimeFormat)); });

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
