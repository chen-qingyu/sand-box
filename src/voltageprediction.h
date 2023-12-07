#ifndef VOLTAGEPREDICTION_H
#define VOLTAGEPREDICTION_H

#include <QWidget>

namespace Ui
{
class VoltagePrediction;
}

class VoltagePrediction : public QWidget
{
    Q_OBJECT

public:
    explicit VoltagePrediction(QWidget* parent = nullptr);
    ~VoltagePrediction();

private:
    Ui::VoltagePrediction* ui;
};

#endif // VOLTAGEPREDICTION_H
