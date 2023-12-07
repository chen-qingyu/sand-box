#ifndef PREDICTIVEEVALUATION_H
#define PREDICTIVEEVALUATION_H

#include <QWidget>

namespace Ui
{
class PredictiveEvaluation;
}

class PredictiveEvaluation : public QWidget
{
    Q_OBJECT

public:
    explicit PredictiveEvaluation(QWidget* parent = nullptr);
    ~PredictiveEvaluation();

private:
    Ui::PredictiveEvaluation* ui;
};

#endif // PREDICTIVEEVALUATION_H
