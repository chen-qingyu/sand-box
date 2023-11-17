#include "parametercheck.h"
#include "ui_parametercheck.h"

#include "mainwindow.h"

#include "utility.h"

#include <QDateTime>

ParameterCheck::ParameterCheck(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::ParameterCheck)
{
    ui->setupUi(this);

    connect(ui->comboThat, &QComboBox::currentTextChanged, this, [&]() { displayTable(ui->tableThat, ui->comboThat->currentData().toInt()); });
}

ParameterCheck::~ParameterCheck()
{
    delete ui;
}

void ParameterCheck::display(int idxThis) const
{
    ui->comboThis->setPlaceholderText(QString::fromStdString(MainWindow::missions_[idxThis].code));
    ui->comboThat->clear();

    displayTable(ui->tableThis, idxThis);

    for (int i = 0; i < MainWindow::missions_.size(); ++i) {
        if ((i != idxThis) && (MainWindow::missions_[i].rocket_model == MainWindow::missions_[idxThis].rocket_model)) {
            if (ui->comboThat->findText(QString::fromStdString(MainWindow::missions_[i].code)) == -1) {
                ui->comboThat->addItem(QString::fromStdString(MainWindow::missions_[i].code), i);
            }
        }
    }
    // TODO 加最近的
}

void ParameterCheck::displayTable(QTableWidget *table, int index) const
{
    table->clear();
    table->setRowCount(0);

    Utility::setTableHeaders(table, {"参数名称", "参数值"});
    Utility::appendTableRow(table, {"任务简介", QString::fromStdString(MainWindow::missions_[index].brief)});
    Utility::appendTableRow(table, {"任务标志", QString::fromStdString(MainWindow::missions_[index].mark)});
    Utility::appendTableRow(table, {"火箭型号", QString::fromStdString(MainWindow::missions_[index].rocket_model)});
    Utility::appendTableRow(table, {"坐标系", QString::fromStdString(MainWindow::missions_[index].coordinate)});
    Utility::appendTableRow(table, {"通信方式", QString::fromStdString(MainWindow::missions_[index].method)});
    Utility::appendTableRow(table,
                            {"发射点参数",
                             QString("%1 (经度：%2, 纬度：%3, 高程：%4)")
                                 .arg(QString::fromStdString(MainWindow::missions_[index].launch_point))
                                 .arg(MainWindow::missions_[index].launch_longitude)
                                 .arg(MainWindow::missions_[index].launch_latitude)
                                 .arg(MainWindow::missions_[index].launch_altitude)});
    Utility::appendTableRow(table, {"发射方位角", QString::number(MainWindow::missions_[index].launch_azimuth)});
    Utility::appendTableRow(table, {"发射时间", QDateTime::fromSecsSinceEpoch(MainWindow::missions_[index].launch_time).toString("yyyy.MM.dd hh:mm:ss")});
}
