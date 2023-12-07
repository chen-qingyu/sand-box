#include "stationinformation.h"
#include "ui_stationinformation.h"

StationInformation::StationInformation(QWidget* parent)
    : QWidget(parent)
    , ui(new Ui::StationInformation)
{
    ui->setupUi(this);
}

StationInformation::~StationInformation()
{
    delete ui;
}
