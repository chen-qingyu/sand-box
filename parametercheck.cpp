#include "parametercheck.h"
#include "ui_parametercheck.h"

ParameterCheck::ParameterCheck(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::ParameterCheck)
{
    ui->setupUi(this);

    ui->comboCurrentMission->setPlaceholderText("05-118");
    ui->comboSelectMission->addItems({"05-111", "05-222", "05-333"});
}

ParameterCheck::~ParameterCheck()
{
    delete ui;
}
