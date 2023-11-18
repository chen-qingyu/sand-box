#include "missionselection.h"
#include "ui_missionselection.h"

#include <QDateTime>
#include <QMessageBox>

#include "mainwindow.h"

#include "utility.h"

MissionSelection::MissionSelection(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::MissionSelection)
{
    ui->setupUi(this);

    connect(ui->btnSelect, &QPushButton::clicked, this, &MissionSelection::jump);
    connect(ui->lineSearch, &QLineEdit::textChanged, this, &MissionSelection::search);
    connect(ui->comboModel, &QComboBox::currentTextChanged, this, &MissionSelection::search);

    Utility::setTableHeaders(ui->tableMission, {"任务代号", "任务标志", "火箭型号", "坐标系", "通信方式", "发射点", "发射方位角", "发射时间"});
    for (const auto &mission : MainWindow::missions_) {
        Utility::appendTableRow(ui->tableMission,
                                {
                                    mission.code,
                                    mission.mark,
                                    mission.rocket_model,
                                    mission.coordinate,
                                    mission.method,
                                    mission.launch_point,
                                    QString::number(mission.launch_azimuth),
                                    mission.launch_time.toString("yyyy.MM.dd hh:mm:ss"),
                                });
    }

    for (int i = 0; i < MainWindow::missions_.size(); ++i) {
        if (ui->comboModel->findText(MainWindow::missions_[i].rocket_model) == -1) {
            ui->comboModel->addItem(MainWindow::missions_[i].rocket_model);
        }
    }
}

MissionSelection::~MissionSelection()
{
    delete ui;
}

void MissionSelection::search()
{
    QString line = ui->lineSearch->text();
    QString combo = ui->comboModel->currentText();
    for (int r = 0; r < ui->tableMission->rowCount(); ++r) {
        ui->tableMission->setRowHidden(r,
                                       (ui->tableMission->item(r, COL_CODE)->text().contains(line, Qt::CaseInsensitive) == false)
                                           || (combo != "全部" && ui->tableMission->item(r, COL_ROCKET_MODEL)->text() != combo));
    }
}

void MissionSelection::jump()
{
    if (ui->tableMission->currentRow() == -1) {
        QMessageBox::warning(this, "温馨提示", "请选择一个任务");
        return;
    }
    emit selected(ui->tableMission->currentRow());
}
