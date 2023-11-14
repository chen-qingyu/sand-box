#include "missionselection.h"
#include "ui_missionselection.h"

MissionSelection::MissionSelection(QWidget *parent) :
    QWidget(parent),
    ui(new Ui::MissionSelection)
{
    ui->setupUi(this);
}

MissionSelection::~MissionSelection()
{
    delete ui;
}
