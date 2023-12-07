#include "riskanalysis.h"
#include "ui_riskanalysis.h"

RiskAnalysis::RiskAnalysis(QWidget* parent)
    : QWidget(parent)
    , ui(new Ui::RiskAnalysis)
{
    ui->setupUi(this);
}

RiskAnalysis::~RiskAnalysis()
{
    delete ui;
}
