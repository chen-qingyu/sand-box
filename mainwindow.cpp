#include "mainwindow.h"
#include "ui_mainwindow.h"

#include <QDateTime>
#include <QPushButton>
#include <QTimer>

#include "missionselection.h"
#include "parametercheck.h"

MainWindow::MainWindow(QWidget *parent)
    : QMainWindow(parent)
    , ui(new Ui::MainWindow)
    , timer_(new QTimer(this))
{
    ui->setupUi(this);

    timer_->start(1000);
    connect(timer_, &QTimer::timeout, this, [&]() { ui->labelDatetime->setText(QDateTime::currentDateTime().toString("yyyy.MM.dd hh:mm:ss")); });

    if (loadMissions()) {
        qInfo() << "Loaded missions.";
    } else {
        qWarning() << "Warning: Load missions failed.";
    }

    ui->display->addWidget(new MissionSelection());
    ui->display->addWidget(new ParameterCheck());

    connect(ui->btn_1, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(0); });
    connect(ui->btn_2, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(1); });

    //    connect(static_cast<MissionSelection *>(ui->display->widget(0)), &MissionSelection::selectMission, this, [&]() { ui->display->widget(1) });
    connect(static_cast<MissionSelection *>(ui->display->widget(0)), &MissionSelection::selectMission, this, [&]() { ui->display->setCurrentIndex(1); });
    connect(static_cast<MissionSelection *>(ui->display->widget(0)), &MissionSelection::selectMission, static_cast<ParameterCheck *>(ui->display->widget(1)), &ParameterCheck::display);
}

MainWindow::~MainWindow()
{
    delete ui;
}

QList<Mission> MainWindow::missions_ = {};

bool MainWindow::loadMissions()
{
    missions_.append(Mission("这是任务简介1",
                             "15-273",
                             "21A8H",
                             "DF-37",
                             "CGCS2000",
                             "密文",
                             "火星发射场",
                             284.5,
                             111.111,
                             222.222,
                             333.333,
                             QDateTime(QDateTime::currentDateTime()).toSecsSinceEpoch(),
                             {{"一二级分离", 79.55}, {"二三级分离", 141.5}},
                             {{"38#", "LD-3702", 50, 185}, {"沙湖", "XL-3207", 75, 245}}));

    missions_.append(Mission("这是任务简介2",
                             "15-118",
                             "1470h",
                             "CZ-2D",
                             "CGCS2000",
                             "密文",
                             "海王星发射场",
                             185.424,
                             444.444,
                             555.555,
                             666.666,
                             QDateTime(QDateTime::currentDateTime().addYears(1)).toSecsSinceEpoch(),
                             {{"一二级分离", 154.122}, {"整流罩分离", 201.122}},
                             {{"38#", "LD-3702", 60, 450}, {"离石", "LD-3703", 97, 450}}));

    return true;
}
