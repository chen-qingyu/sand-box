#include "predictiveevaluation.h"
#include "ui_predictiveevaluation.h"

PredictiveEvaluation::PredictiveEvaluation(QWidget* parent)
    : QWidget(parent)
    , ui(new Ui::PredictiveEvaluation)
{
    ui->setupUi(this);
}

PredictiveEvaluation::~PredictiveEvaluation()
{
    delete ui;
}
