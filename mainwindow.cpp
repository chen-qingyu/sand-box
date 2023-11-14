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
    , timer_(new QTimer())
{
    ui->setupUi(this);

    ui->display->addWidget(new MissionSelection());
    ui->display->addWidget(new ParameterCheck());

    connect(ui->btn_1, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(0); });
    connect(ui->btn_2, &QPushButton::clicked, this, [&]() { ui->display->setCurrentIndex(1); });

    timer_->start(1000);
    connect(timer_, &QTimer::timeout, this, [&]() {
        ui->labelDatetime->setText(QDateTime::currentDateTime().toString("yyyy.MM.dd hh:mm:ss"));
    });
}

MainWindow::~MainWindow()
{
    delete ui;
}
