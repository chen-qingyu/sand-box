#include "missionsimulation.h"
#include "ui_missionsimulation.h"

MissionSimulation::MissionSimulation(QWidget* parent)
    : QWidget(parent)
    , ui(new Ui::MissionSimulation)
{
    ui->setupUi(this);
}

MissionSimulation::~MissionSimulation()
{
    delete ui;
}
