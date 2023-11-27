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

    connect(ui->comboThat, &QComboBox::currentTextChanged, this, [&]() {
        showTable(ui->tableThat, ui->comboThat->currentData().toInt());
        // 基本信息
        showCompare(ui->tableThis, ui->tableThat, ui->tableThat->rowCount() - 2, 1);
        // 特征点
        showCompare(static_cast<QTableWidget *>(ui->tableThis->cellWidget(ui->tableThis->rowCount() - 2, 0)),
                    static_cast<QTableWidget *>(ui->tableThat->cellWidget(ui->tableThat->rowCount() - 2, 0)),
                    std::min(static_cast<QTableWidget *>(ui->tableThis->cellWidget(ui->tableThis->rowCount() - 2, 0))->rowCount(),
                             static_cast<QTableWidget *>(ui->tableThat->cellWidget(ui->tableThat->rowCount() - 2, 0))->rowCount()),
                    2);
        // 任务段
        showCompare(static_cast<QTableWidget *>(ui->tableThis->cellWidget(ui->tableThis->rowCount() - 1, 0)),
                    static_cast<QTableWidget *>(ui->tableThat->cellWidget(ui->tableThat->rowCount() - 1, 0)),
                    std::min(static_cast<QTableWidget *>(ui->tableThis->cellWidget(ui->tableThis->rowCount() - 1, 0))->rowCount(),
                             static_cast<QTableWidget *>(ui->tableThat->cellWidget(ui->tableThat->rowCount() - 1, 0))->rowCount()),
                    4);
    });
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

    showTable(ui->tableThis, idxThis);

    for (int i = 0; i < Data::missions.size(); ++i) {
        if ((i != idxThis) && (Data::missions[i].rocket_model == Data::missions[idxThis].rocket_model) && (ui->comboThat->findText(Data::missions[i].code) == -1)) {
            ui->comboThat->addItem(Data::missions[i].code, i);
        }
    }
}

void ParameterQuery::showTable(QTableWidget *table, int index) const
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

    // 特征点
    QTableWidget *tableUniquePoint = new QTableWidget;
    Tool::setTableHeaders(tableUniquePoint, {"参数名称", "装订值"});
    tableUniquePoint->verticalHeader()->hide();
    for (auto &t : Data::missions[index].unique_point) {
        Tool::appendTableRow(tableUniquePoint, {std::get<0>(t), QString::number(std::get<1>(t))});
    }
    int row = table->rowCount();
    table->insertRow(row);
    table->setCellWidget(row, 0, tableUniquePoint);

    // 任务段
    QTableWidget *tableTaskSegment = new QTableWidget;
    Tool::setTableHeaders(tableTaskSegment, {"站点", "设备", "开始时间", "结束时间"});
    tableTaskSegment->verticalHeader()->hide();
    for (const auto &t : Data::missions[index].task_segment) {
        Tool::appendTableRow(tableTaskSegment, {std::get<0>(t), std::get<1>(t), QString::number(std::get<2>(t)), QString::number(std::get<3>(t))});
    }
    row = table->rowCount();
    table->insertRow(row);
    table->setCellWidget(row, 0, tableTaskSegment);

    table->setVerticalHeaderLabels({"任务简介", "任务标志", "火箭型号", "坐标系", "通信方式", "发射点参数", "发射方位角", "发射时间", "特征点", "任务段"});
}

void ParameterQuery::showCompare(QTableWidget *thisTable, QTableWidget *thatTable, int rowCnt, int colCnt) const
{
    for (int r = 0; r < rowCnt; ++r) {
        QString thisInfo;
        for (int c = 0; c < colCnt; ++c) {
            thisInfo += thisTable->item(r, c)->text();
        }
        QString thatInfo;
        for (int c = 0; c < colCnt; ++c) {
            thatInfo += thatTable->item(r, c)->text();
        }
        if (thisInfo != thatInfo) {
            for (int c = 0; c < colCnt; ++c) {
                thatTable->item(r, c)->setForeground(QColor(Qt::red));
            }
        }
    }
}
