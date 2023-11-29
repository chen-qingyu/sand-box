#include "dataquery.h"
#include "ui_dataquery.h"

#include "data.h"
#include "tool.h"

DataQuery::DataQuery(QWidget *parent) :
    QWidget(parent),
    ui(new Ui::DataQuery)
{
    ui->setupUi(this);

    connect(ui->btnStart, &QPushButton::clicked, this, &DataQuery::showEquipmentData);
}

DataQuery::~DataQuery()
{
    delete ui;
}

void DataQuery::showEquipmentData()
{
    Tool::loadEquipmentData(Data::currentMissionId);

    qDebug() << Data::equipmentData[0].equipmentName;
}
