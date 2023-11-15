#include "missionselection.h"
#include "ui_missionselection.h"

#include <QDateTime>

#include "mainwindow.h"

#include "utility.h"

MissionSelection::MissionSelection(QWidget *parent) :
    QWidget(parent),
    ui(new Ui::MissionSelection)
{
    ui->setupUi(this);

    connect(ui->btnSelect, &QPushButton::clicked, this, [&]() { emit selected(ui->tableMission->currentRow()); });
    connect(ui->lineSearch, &QLineEdit::textChanged, this, &MissionSelection::search);

    Utility::setTableHeaders(ui->tableMission, {"任务代号", "任务标志", "火箭型号", "坐标系", "通信方式", "发射点", "发射方位角", "发射时间"});

    for (const auto &mission : MainWindow::missions_) {
        Utility::appendTableRow(ui->tableMission,
                                {
                                    QString::fromStdString(mission.code),
                                    QString::fromStdString(mission.mark),
                                    QString::fromStdString(mission.rocket_model),
                                    QString::fromStdString(mission.coordinate),
                                    QString::fromStdString(mission.method),
                                    QString::fromStdString(mission.launch_point),
                                    QString::number(mission.launch_azimuth),
                                    QDateTime::fromSecsSinceEpoch(mission.launch_time).toString("yyyy-MM-dd hh:mm:ss"),
                                });
    }
}

MissionSelection::~MissionSelection()
{
    delete ui;
}

void MissionSelection::search(const QString &str)
{
    for (int r = 0; r < ui->tableMission->rowCount(); ++r) {
        ui->tableMission->setRowHidden(r, ui->tableMission->item(r, 0)->text().contains(str, Qt::CaseInsensitive) == false);
    }
}
