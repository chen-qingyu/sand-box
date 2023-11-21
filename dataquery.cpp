#include "dataquery.h"
#include "ui_dataquery.h"

DataQuery::DataQuery(QWidget *parent) :
    QWidget(parent),
    ui(new Ui::DataQuery)
{
    ui->setupUi(this);
}

DataQuery::~DataQuery()
{
    delete ui;
}
