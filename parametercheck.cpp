#include "parametercheck.h"
#include "ui_parametercheck.h"

#include "mainwindow.h"

#include "utility.h"

ParameterCheck::ParameterCheck(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::ParameterCheck)
{
    ui->setupUi(this);

    ui->comboSelectMission->addItems({"05-111", "05-222", "05-333"});
}

ParameterCheck::~ParameterCheck()
{
    delete ui;
}

void ParameterCheck::display(int row)
{
    ui->tableCurrentMission->clear();
    ui->tableCurrentMission->setRowCount(0);

    ui->comboCurrentMission->setPlaceholderText(QString::fromStdString(MainWindow::missions_[row].code));
    Utility::setTableHeaders(ui->tableCurrentMission, {"参数名称", "参数值"});
    Utility::appendTableRow(ui->tableCurrentMission, {"任务简介", QString::fromStdString(MainWindow::missions_[row].brief)});
    Utility::appendTableRow(ui->tableCurrentMission, {"任务代号", QString::fromStdString(MainWindow::missions_[row].code)});
}
