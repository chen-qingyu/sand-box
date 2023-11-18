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
    QSqlDatabase db = QSqlDatabase::addDatabase("QPSQL"); // psql (PostgreSQL) 16.1
    db.setHostName("127.0.0.1");
    db.setDatabaseName("SandBox");
    db.setPort(5432);
    db.setUserName("postgres");
    db.setPassword("1234,abcd");
#else
    QSqlDatabase db = QSqlDatabase::addDatabase("QSQLITE");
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
        missions_.append(Mission(query.value(0).toString().toStdString(),
                                 query.value(1).toString().toStdString(),
                                 query.value(2).toString().toStdString(),
                                 query.value(3).toString().toStdString(),
                                 query.value(4).toString().toStdString(),
                                 query.value(5).toString().toStdString(),
                                 query.value(6).toString().toStdString(),

                                 query.value(7).toDouble(),
                                 query.value(8).toDouble(),
                                 query.value(9).toDouble(),
                                 query.value(10).toDouble(),

                                 query.value(11).toLongLong()));
    }
}
