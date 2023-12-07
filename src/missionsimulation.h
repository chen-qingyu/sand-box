#ifndef MISSIONSIMULATION_H
#define MISSIONSIMULATION_H

#include <QWidget>

namespace Ui {
class MissionSimulation;
}

class MissionSimulation : public QWidget
{
    Q_OBJECT

public:
    explicit MissionSimulation(QWidget *parent = nullptr);
    ~MissionSimulation();

private:
    Ui::MissionSimulation *ui;
};

#endif // MISSIONSIMULATION_H
