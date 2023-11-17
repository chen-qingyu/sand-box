#include "missionselection.h"
#include "ui_missionselection.h"

#include <QDateTime>
#include <QMessageBox>
#include <QSet>

#include "mainwindow.h"

#include "utility.h"

MissionSelection::MissionSelection(QWidget *parent)
    : QWidget(parent)
    , ui(new Ui::MissionSelection)
{
    ui->setupUi(this);

    connect(ui->btnSelect, &QPushButton::clicked, this, &MissionSelection::jump);
    connect(ui->lineSearch, &QLineEdit::textChanged, this, &MissionSelection::search);
    connect(ui->comboModel, &QComboBox::currentTextChanged, this, &MissionSelection::refresh);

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

    QStringList rocket_models;
    for (int i = 0; i < MainWindow::missions_.size(); ++i) {
        rocket_models << QString::fromStdString(MainWindow::missions_[i].rocket_model);
    }
    QSet<QString> unique(rocket_models.begin(), rocket_models.end());
    ui->comboModel->addItems(unique.values());
}

MissionSelection::~MissionSelection()
{
    delete ui;
}

void MissionSelection::search(const QString &str)
{
    disconnect(ui->comboModel, &QComboBox::currentTextChanged, this, &MissionSelection::refresh);
    ui->comboModel->setCurrentIndex(0);
    connect(ui->comboModel, &QComboBox::currentTextChanged, this, &MissionSelection::refresh);
    for (int r = 0; r < ui->tableMission->rowCount(); ++r) {
        ui->tableMission->setRowHidden(r, ui->tableMission->item(r, COL_CODE)->text().contains(str, Qt::CaseInsensitive) == false);
    }
}

void MissionSelection::refresh(const QString &str)
{
    disconnect(ui->lineSearch, &QLineEdit::textChanged, this, &MissionSelection::search);
    ui->lineSearch->clear();
    connect(ui->lineSearch, &QLineEdit::textChanged, this, &MissionSelection::search);
    for (int r = 0; r < ui->tableMission->rowCount(); ++r) {
        ui->tableMission->setRowHidden(r, str != "全部" && ui->tableMission->item(r, COL_ROCKET_MODEL)->text() != str);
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
