#ifndef RISKANALYSIS_H
#define RISKANALYSIS_H

#include <QWidget>

namespace Ui {
class RiskAnalysis;
}

class RiskAnalysis : public QWidget
{
    Q_OBJECT

public:
    explicit RiskAnalysis(QWidget *parent = nullptr);
    ~RiskAnalysis();

private:
    Ui::RiskAnalysis *ui;
};

#endif // RISKANALYSIS_H
