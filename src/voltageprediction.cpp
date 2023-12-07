#include "voltageprediction.h"
#include "ui_voltageprediction.h"

VoltagePrediction::VoltagePrediction(QWidget* parent)
    : QWidget(parent)
    , ui(new Ui::VoltagePrediction)
{
    ui->setupUi(this);
}

VoltagePrediction::~VoltagePrediction()
{
    delete ui;
}
