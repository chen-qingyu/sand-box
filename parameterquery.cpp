#include "parameterquery.h"
#include "ui_parameterquery.h"

#include <QDateTime>

#include "data.h"
#include "tool.h"

ParameterQuery::ParameterQuery(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::ParameterQuery)
{
    ui->setupUi(this);

    connect(ui->comboThat, &QComboBox::currentTextChanged, this, [&]() { displayTable(ui->tableThat, ui->comboThat->currentData().toInt()); });
}

ParameterQuery::~ParameterQuery()
{
    delete ui;
}

void ParameterQuery::display(int idxThis) const
{
    ui->comboThis->setPlaceholderText(Data::missions[idxThis].code);
    ui->comboThat->clear();

    ui->tableThat->clearContents();
    ui->tableThat->setRowCount(0);

    displayTable(ui->tableThis, idxThis);

    for (int i = 0; i < Data::missions.size(); ++i) {
        if ((i != idxThis) && (Data::missions[i].rocket_model == Data::missions[idxThis].rocket_model)) {
            if (ui->comboThat->findText(Data::missions[i].code) == -1) {
                ui->comboThat->addItem(Data::missions[i].code, i);
            }
        }
    }
    // TODO 加最近的
}

void ParameterQuery::displayTable(QTableWidget *table, int index) const
{
    table->clearContents();
    table->setRowCount(0);
    table->horizontalHeader()->hide();

    Tool::setTableHeaders(table, {"参数值"});
    Tool::appendTableRow(table, {Data::missions[index].brief});
    Tool::appendTableRow(table, {Data::missions[index].mark});
    Tool::appendTableRow(table, {Data::missions[index].rocket_model});
    Tool::appendTableRow(table, {Data::missions[index].coordinate});
    Tool::appendTableRow(table, {Data::missions[index].method});
    Tool::appendTableRow(table,
                         {QString("%1 (经度：%2, 纬度：%3, 高程：%4)")
                              .arg(Data::missions[index].launch_point)
                              .arg(Data::missions[index].launch_longitude)
                              .arg(Data::missions[index].launch_latitude)
                              .arg(Data::missions[index].launch_altitude)});
    Tool::appendTableRow(table, {QString::number(Data::missions[index].launch_azimuth)});
    Tool::appendTableRow(table, {Data::missions[index].launch_time.toString(Tool::DATETIME_FORMAT)});

    table->setVerticalHeaderLabels({"任务简介", "任务标志", "火箭型号", "坐标系", "通信方式", "发射点参数", "发射方位角", "发射时间"});
}
